/** Keeps one sealed box per vault, and the last few before it. Two devices can't overwrite each other unseen. */
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const VAULT = /^[0-9a-f]{32}$/;
const KEEP = 30;
export const tagOf = (b: Uint8Array): string => `"${createHash("sha256").update(b).digest("hex")}"`;

export class Boxes {
  private readonly dir: string;
  private readonly locks = new Map<string, Promise<unknown>>();
  constructor(dir: string) {
    this.dir = dir;
  }
  private path(id: string, file = "current"): string {
    if (!VAULT.test(id)) throw new Error("not a vault");
    return join(this.dir, "vaults", id, file);
  }
  async get(id: string): Promise<{ blob: Buffer; etag: string } | null> {
    try {
      const blob = await readFile(this.path(id));
      return { blob, etag: tagOf(blob) };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
  /** One writer at a time per vault, so "has it changed since you looked?" can be answered truthfully. */
  put(id: string, blob: Buffer, want: { match: string } | { none: true }): Promise<{ etag: string; made: boolean } | null> {
    const turn = (this.locks.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const have = await this.get(id);
      if ("none" in want ? have !== null : have?.etag !== want.match) return null;
      await mkdir(this.path(id, "history"), { recursive: true });
      if (have) await writeFile(this.path(id, join("history", `${Date.now()}`)), have.blob, { mode: 0o600 });
      const tmp = this.path(id, "current.new");
      await writeFile(tmp, blob, { mode: 0o600, flush: true });
      await rename(tmp, this.path(id));
      const old = (await readdir(this.path(id, "history"))).sort((a, b) => Number(b) - Number(a)).slice(KEEP);
      await Promise.all(old.map((f) => rm(this.path(id, join("history", f)), { force: true })));
      return { etag: tagOf(blob), made: have === null };
    });
    this.locks.set(id, turn);
    return turn;
  }
  async list(): Promise<{ id: string; at: number; bytes: number }[]> {
    const ids = await readdir(join(this.dir, "vaults")).catch(() => [] as string[]);
    const all = await Promise.all(ids.filter((id) => VAULT.test(id)).map(async (id) => {
      const s = await stat(this.path(id)).catch(() => null);
      return s && { id, at: Math.round(s.mtimeMs), bytes: s.size };
    }));
    return all.filter((x) => x !== null).sort((a, b) => b.at - a.at);
  }
}
