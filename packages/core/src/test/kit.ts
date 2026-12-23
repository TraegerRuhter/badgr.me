/** Shared by the tests. Never imported by the app. */
import { type Doc, type Reminder, emptyDoc, newReminder } from "../model";
import { DEFAULTS, type Settings } from "../settings";
import { iso, parts } from "../time";

export const NOW = new Date(2026, 11, 14, 8, 0, 0).getTime(); // Monday 14 Dec 2026, 8:00
export const at = (d: number, h: number, mi = 0, mo = 11, y = 2026): number => new Date(y, mo, d, h, mi).getTime();
export const S = (patch: Partial<Settings> = {}): Settings => ({ ...DEFAULTS, ...patch });
export const quiet = S({ "nag.on": false });
export const rem = (due: number | null, patch: Partial<Reminder> = {}): Reminder =>
  newReminder(NOW, { title: "Test", dueAt: due === null ? null : iso(due), ...patch });
export const doc = (reminders: Reminder[], patch: Partial<Doc> = {}): Doc => ({ ...emptyDoc(NOW), reminders, ...patch });
export const hm = (t: number): string => {
  const p = parts(t);
  return `${p.d} ${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`;
};

/** Small seeded generator: `r(n)` is a whole number below n. Same seed, same test, every time. */
export function rng(seed: number): (n: number) => number {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}
