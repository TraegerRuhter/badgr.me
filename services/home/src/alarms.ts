/** Rings phones that have badgr.me shut. Holds times and sealed messages, and can't read a word of them. */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { isPushService, newIdentity, send, type Identity, type Sent, type Subscription } from "./push.ts";

export interface Alarm {
  at: number;
  data: string;
}
interface Device {
  sub: Subscription;
  alarms: Alarm[];
  heardAt: number;
}
interface Saved {
  identity: Identity;
  devices: Record<string, Device>;
}

const MOST_ALARMS = 400;
const MOST_DEVICES = 50;
/** Later than this and it would be a surprise, not a reminder. The app lists what was missed. */
const TOO_LATE = 10 * 60_000;
const FORGET_AFTER = 120 * 86_400_000;

export const deviceId = (endpoint: string): string => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);

export class Alarms {
  private saved!: Saved;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> = Promise.resolve();
  private busy = false;
  private readonly dir: string;
  private readonly contact: string;
  private readonly post: (s: Subscription, data: string, id: Identity, contact: string, ttl: number) => Promise<Sent>;

  constructor(dir: string, contact: string, post: Alarms["post"] = send) {
    this.dir = dir;
    this.contact = contact;
    this.post = post;
  }

  async open(): Promise<this> {
    await mkdir(this.dir, { recursive: true });
    try {
      this.saved = JSON.parse(await readFile(join(this.dir, "alarms.json"), "utf8")) as Saved;
      if (!this.saved.identity?.privateKey || !this.saved.devices) throw new Error("incomplete");
    } catch (e) {
      // Only a first run may make a new identity: a new one silently cuts off every phone.
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw new Error(`alarms.json can't be read (${(e as Error).message}). Fix or remove it.`);
      this.saved = { identity: newIdentity(), devices: {} };
      await this.save();
    }
    this.wind();
    return this;
  }
  get publicKey(): string {
    return this.saved.identity.publicKey;
  }
  get waiting(): number {
    return Object.values(this.saved.devices).reduce((n, d) => n + d.alarms.length, 0);
  }

  /** Swaps a device's whole list. Throws in plain words when it isn't one. */
  async set(body: unknown, now = Date.now()): Promise<number> {
    const b = body as { sub?: Subscription; alarms?: unknown };
    const sub = b?.sub;
    if (!sub || !isPushService(sub.endpoint) || typeof sub.keys?.p256dh !== "string" || typeof sub.keys?.auth !== "string") throw new Error("not a push subscription");
    if (Buffer.from(sub.keys.p256dh, "base64url").length !== 65 || Buffer.from(sub.keys.auth, "base64url").length !== 16) throw new Error("not a push subscription");
    if (!Array.isArray(b.alarms) || b.alarms.length > MOST_ALARMS) throw new Error("not a list of alarms");
    const alarms = b.alarms.map((a: Alarm) => {
      if (!Number.isFinite(a?.at) || typeof a.data !== "string" || a.data.length > 3_600) throw new Error("not an alarm");
      return { at: a.at, data: a.data };
    }).filter((a) => a.at > now - 1_000).sort((x, y) => x.at - y.at);
    const id = deviceId(sub.endpoint);
    if (!this.saved.devices[id] && Object.keys(this.saved.devices).length >= MOST_DEVICES) throw new Error("too many devices");
    this.saved.devices[id] = { sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, alarms, heardAt: now };
    await this.save();
    this.wind();
    return alarms.length;
  }
  async drop(endpoint: string): Promise<void> {
    delete this.saved.devices[deviceId(endpoint)];
    await this.save();
    this.wind();
  }

  /** Sends whatever is due. Public so a test can move time itself. */
  async ring(now = Date.now()): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const jobs: Promise<void>[] = [];
      for (const [id, d] of Object.entries(this.saved.devices)) {
        const due = d.alarms.filter((a) => a.at <= now);
        if (!due.length && now - d.heardAt > FORGET_AFTER && !d.alarms.length) delete this.saved.devices[id];
        for (const a of due) {
          if (now - a.at > TOO_LATE) {
            this.take(id, a);
            continue;
          }
          jobs.push(this.post(d.sub, a.data, this.saved.identity, this.contact, 3_600).then((how) => {
            if (how === "gone") delete this.saved.devices[id];
            // Anything else is tried again until it's too late to matter.
            else if (how !== "retry") this.take(id, a);
          }));
        }
      }
      await Promise.all(jobs);
      if (jobs.length) await this.save();
    } finally {
      this.busy = false;
    }
  }
  /** By value: the device may have handed in a new list while this one was on its way. */
  private take(id: string, a: Alarm): void {
    const d = this.saved.devices[id];
    if (d) d.alarms = d.alarms.filter((x) => x !== a && !(x.at === a.at && x.data === a.data));
  }

  private wind(): void {
    if (this.timer) clearTimeout(this.timer);
    let next = Infinity;
    for (const d of Object.values(this.saved.devices)) if (d.alarms.length) next = Math.min(next, d.alarms[0].at);
    if (next === Infinity) return;
    // Never sleep longer than a minute: a clock that jumps shouldn't cost anyone an alarm.
    const wait = Math.min(60_000, Math.max(next - Date.now(), next <= Date.now() ? 5_000 : 0));
    this.timer = setTimeout(() => void this.ring().catch((e) => console.error("ring:", (e as Error).message)).finally(() => this.wind()), wait);
  }
  private save(): Promise<void> {
    const text = JSON.stringify(this.saved);
    this.writing = this.writing.catch(() => {}).then(async () => {
      const file = join(this.dir, "alarms.json");
      await writeFile(`${file}.new`, text, { mode: 0o600 });
      await rename(`${file}.new`, file);
    });
    return this.writing;
  }
  async close(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    await this.writing;
  }
}
