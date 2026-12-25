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
/** Longer than this, sealed, and no push service would carry it. */
const MOST_TEXT = 3_600;

export const deviceId = (endpoint: string): string => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);

export class Alarms {
  private saved!: Saved;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> = Promise.resolve();
  /** On their way right now. */
  private readonly flying = new Set<Alarm>();
  /** Phones whose push service isn't answering, and when to try it again. */
  private readonly rest = new Map<string, { tries: number; until: number }>();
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
    const given = b.alarms.map((a: Alarm) => {
      if (!Number.isFinite(a?.at) || typeof a.data !== "string") throw new Error("not an alarm");
      return { at: a.at, data: a.data };
    });
    // One that's too long must not cost the others their place.
    const alarms = given.filter((a) => a.at > now - 1_000 && a.data.length <= MOST_TEXT).sort((x, y) => x.at - y.at);
    const long = given.filter((a) => a.data.length > MOST_TEXT).length;
    if (long) console.error(`push: left out ${long} too long to send`);
    const id = deviceId(sub.endpoint);
    if (!this.saved.devices[id] && Object.keys(this.saved.devices).length >= MOST_DEVICES) {
      // Make room by forgetting whichever has been silent longest and has nothing left to ring.
      const idle = Object.entries(this.saved.devices).filter(([, d]) => !d.alarms.length).sort(([, x], [, y]) => x.heardAt - y.heardAt)[0];
      if (!idle) throw new Error("too many devices");
      delete this.saved.devices[idle[0]];
    }
    this.rest.delete(id);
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

  /** Sends whatever is due. Public so a test can move time itself. One phone that's slow to answer holds up nobody else. */
  async ring(now = Date.now()): Promise<void> {
    const jobs: Promise<void>[] = [];
    let changed = false;
    for (const [id, d] of Object.entries(this.saved.devices)) {
      if (now - d.heardAt > FORGET_AFTER && !d.alarms.length) {
        delete this.saved.devices[id];
        changed = true;
        continue;
      }
      if ((this.rest.get(id)?.until ?? 0) > now) continue;
      for (const a of d.alarms.filter((x) => x.at <= now && !this.flying.has(x))) {
        if (now - a.at > TOO_LATE) {
          this.take(id, a);
          changed = true;
        } else jobs.push(this.one(id, d.sub, a, now));
      }
    }
    if (changed) await this.save();
    await Promise.all(jobs);
  }
  private async one(id: string, sub: Subscription, a: Alarm, now: number): Promise<void> {
    this.flying.add(a);
    try {
      const how = await this.post(sub, a.data, this.saved.identity, this.contact, 3_600);
      if (how === "retry") {
        // Tried again until it's too late to matter, a little less often each time.
        const tries = (this.rest.get(id)?.tries ?? 0) + 1;
        this.rest.set(id, { tries, until: now + Math.min(60_000, 5_000 * 2 ** (tries - 1)) });
        return;
      }
      this.rest.delete(id);
      if (how === "gone") delete this.saved.devices[id];
      else this.take(id, a);
      if (how !== "ok") console.error(`push: ${id.slice(0, 6)} ${how === "gone" ? "has gone, forgotten" : "was refused"}`);
    } finally {
      this.flying.delete(a);
    }
    await this.save();
  }
  /** By value: the device may have handed in a new list while this one was on its way. */
  private take(id: string, a: Alarm): void {
    const d = this.saved.devices[id];
    if (d) d.alarms = d.alarms.filter((x) => x !== a && !(x.at === a.at && x.data === a.data));
  }

  private wind(): void {
    if (this.timer) clearTimeout(this.timer);
    let next = Infinity;
    for (const [id, d] of Object.entries(this.saved.devices)) {
      const a = d.alarms.find((x) => !this.flying.has(x));
      if (a) next = Math.min(next, Math.max(a.at, this.rest.get(id)?.until ?? 0));
    }
    if (next === Infinity) return;
    // Never sleep longer than a minute: a clock that jumps shouldn't cost anyone an alarm.
    const wait = Math.min(60_000, Math.max(0, next - Date.now()));
    this.timer = setTimeout(() => {
      void this.ring().catch((e) => console.error("ring:", (e as Error).message)).finally(() => this.wind());
      // Don't wait for those to land before looking out for the next.
      this.wind();
    }, wait);
  }
  private save(): Promise<void> {
    const text = JSON.stringify(this.saved);
    this.writing = this.writing.catch(() => {}).then(async () => {
      const file = join(this.dir, "alarms.json");
      // On the disk before it takes the old one's place, or a power cut can leave neither.
      await writeFile(`${file}.new`, text, { mode: 0o600, flush: true });
      await rename(`${file}.new`, file);
    });
    return this.writing;
  }
  async close(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    await this.writing;
  }
}
