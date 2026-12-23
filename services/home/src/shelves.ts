/** Where a parcel waits while someone walks to their other device. In memory only, and never for long. */
export const SHELF = /^[0-9A-HJKMNP-TV-Z]{2}$/;
const HOUR = 3_600_000;
const MOST = 8;

export class Shelves {
  private readonly held = new Map<string, { blob: Buffer; until: number }>();
  private clear(now: number): void {
    for (const [k, v] of this.held) if (v.until <= now) this.held.delete(k);
  }
  /** False when that shelf is taken, null when they all are. */
  put(shelf: string, blob: Buffer, now = Date.now()): boolean | null {
    this.clear(now);
    if (this.held.has(shelf)) return false;
    if (this.held.size >= MOST) return null;
    this.held.set(shelf, { blob, until: now + HOUR });
    // So it's gone on time even if nobody ever asks again.
    setTimeout(() => this.clear(Date.now()), HOUR + 1_000).unref();
    return true;
  }
  get(shelf: string, now = Date.now()): Buffer | null {
    this.clear(now);
    return this.held.get(shelf)?.blob ?? null;
  }
  drop(shelf: string): void {
    this.held.delete(shelf);
  }
}
