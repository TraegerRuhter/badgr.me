/** Time, to scale: what a strip of hours has on it. Drawn from the same rings that set the alarms. */
import { fireTime } from "./actions";
import { itemAlerts, quietEnd, type Alert } from "./engine";
import type { Doc, Reminder, Timer } from "./model";
import type { Settings } from "./settings";
import { HOUR, addDays, atMinute, startOfDay } from "./time";

export interface Mark {
  at: number;
  /** `main` rings, `nag` is a badgr after it, `heads` is the warning before, `timer` is one running out. */
  kind: "main" | "nag" | "heads" | "timer";
  id: string;
  type: Alert["type"];
}

const KIND: Record<Alert["kind"], Mark["kind"]> = { main: "main", round: "main", place: "main", nag: "nag", timerNag: "nag", heads: "heads", timer: "timer", step: "nag", refill: "heads" };

/** What one thing does in `[from, to]`. A badgr every minute for ever has to stop somewhere: `cap`. */
export function marksOf(item: Reminder | Timer, s: Settings, from: number, to: number, cap = 240): Mark[] {
  const out: Mark[] = [];
  // Most of a long list is for another day. Nothing comes before the first ring but a heads-up.
  if ("dueAt" in item && !item.headsUp.on) {
    const at = fireTime(item);
    if (at === null || at > to) return out;
  }
  for (const a of itemAlerts(item, s, from)) {
    if (a.at > to || out.length >= cap) break;
    out.push({ at: a.at, kind: KIND[a.kind], id: a.itemId, type: a.type });
  }
  return out;
}

/** What everything does in `[from, to]`. `once` is without the badgrs. */
export function marksIn(doc: Pick<Doc, "reminders" | "timers">, s: Settings, from: number, to: number, once = false): Mark[] {
  const rules: Settings = once ? { ...s, "alerts.remindersNag": false, "alerts.placesNag": false, "alerts.timersNag": false } : s;
  return [...doc.reminders, ...doc.timers].flatMap((x) => marksOf(x, rules, from, to)).sort((a, b) => a.at - b.at);
}

/** The quiet stretches in `[from, to]`. */
export function quietIn(s: Settings, from: number, to: number): { from: number; to: number }[] {
  if (!s["quiet.on"]) return [];
  const out: { from: number; to: number }[] = [];
  for (let day = addDays(startOfDay(from), -1); day <= to; day = addDays(day, 1)) {
    const a = atMinute(day, s["quiet.from"]);
    const b = quietEnd(a, s);
    if (b !== null && b > from && a < to) out.push({ from: Math.max(a, from), to: Math.min(b, to) });
  }
  return out;
}

/** How far the tape along the top looks ahead, or null when there's none. */
export const tapeAhead = (s: Settings): number | null => (s["list.tape"] === "off" ? null : Number(s["list.tape"]) * HOUR);

/** The nearest five minutes on the clock, for something dragged. */
export const snapTime = (t: number, by = 5): number => Math.round(t / (by * 60_000)) * by * 60_000;
