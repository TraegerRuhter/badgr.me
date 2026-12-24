/** What goes on the list, in what order, under which heading, and what each row says. */
import { fireTime } from "./actions";
import { checklistProgress, isChecklist } from "./checklist";
import { itemAlerts, nagPlan, nagsSoFar, take } from "./engine";
import type { Category, Doc, Reminder, Timer } from "./model";
import { isLive, isOpen } from "./model";
import { clockParts, dayOf, sayAway, sayDate, sayDayShort, sayDuration, sayHeadsUp, sayRepeat, sayWhen, words } from "./say";
import type { Settings } from "./settings";
import { DAY, addDays, dayNumber, minuteOfDay, ms } from "./time";

export type Bucket = "late" | "today" | "tomorrow" | "week" | "later" | "undated";
const BUCKETS: readonly Bucket[] = ["late", "today", "tomorrow", "week", "later", "undated"];

export function bucketOf(r: Reminder, now: number, s: Settings): Bucket {
  const t = fireTime(r);
  if (t === null) return "undated";
  if (t <= now) return "late";
  const d = dayOf(t, s) - dayOf(now, s);
  if (d <= 0) return "today";
  if (d === 1) return "tomorrow";
  return s["list.week"] && d <= 7 ? "week" : "later";
}

export interface Section {
  id: string;
  title: string;
  /** Said once beside the title: a date, a colour. */
  detail?: string;
  color?: string;
  late?: boolean;
  items: Reminder[];
}

const byTime = (a: Reminder, b: Reminder): number =>
  (fireTime(a) ?? Infinity) - (fireTime(b) ?? Infinity) || b.priority - a.priority || a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1);

export function matches(r: Reminder | Timer, query: string, doc: Pick<Doc, "categories" | "places">): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const cat = doc.categories.find((c) => c.id === r.categoryId)?.name ?? "";
  const place = "place" in r && r.place ? (doc.places.find((p) => p.id === r.place?.placeId)?.name ?? "") : "";
  const steps = "steps" in r ? r.steps.map((x) => x.title).join(" ") : "";
  const hay = `${r.title} ${r.notes} ${cat} ${place} ${steps}`.toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}

export function sections(doc: Doc, s: Settings, now: number, query = ""): Section[] {
  // Places have their own tab, but one that has just gone off is due now, wherever you look.
  const open = doc.reminders.filter((r) => isOpen(r) && (!r.place || r.place.firedAt) && matches(r, query, doc)).sort(byTime);
  const shown = s["list.undated"] === "hide" && !query ? open.filter((r) => fireTime(r) !== null) : open;
  const undatedFirst = s["list.undated"] === "first";
  const arrange = (list: Reminder[]) =>
    undatedFirst ? [...list.filter((r) => fireTime(r) === null), ...list.filter((r) => fireTime(r) !== null)] : list;

  switch (s["list.group"]) {
    case "none":
      return shown.length ? [{ id: "all", title: "Everything", items: arrange(shown) }] : [];
    case "priority":
      return ([3, 2, 1, 0] as const)
        .map((p) => ({ id: `p${p}`, title: ["No priority", "Low", "Medium", "Urgent"][p], items: arrange(shown.filter((r) => r.priority === p)) }))
        .filter((x) => x.items.length);
    case "category": {
      const cats = doc.categories.filter((c) => isLive(c) && c.scope === "reminder");
      const known = new Set(cats.map((c) => c.id));
      return [
        ...cats.map((c: Category) => ({ id: c.id, title: c.name, color: c.color, items: arrange(shown.filter((r) => r.categoryId === c.id)) })),
        { id: "nocat", title: "No category", items: arrange(shown.filter((r) => !r.categoryId || !known.has(r.categoryId))) },
      ].filter((x) => x.items.length);
    }
    case "time": {
      const order = undatedFirst ? (["undated", ...BUCKETS.slice(0, 5)] as const) : BUCKETS;
      const titles: Record<Bucket, string> = { late: "Late", today: "Today", tomorrow: "Tomorrow", week: "Next 7 days", later: "Later", undated: "No date" };
      const detail: Partial<Record<Bucket, string>> = {
        today: sayDate(now - s["time.rollover"] * 3_600_000, now, s),
        tomorrow: sayDate(addDays(now - s["time.rollover"] * 3_600_000, 1), now, s),
      };
      return order
        .map((b) => ({ id: b, title: titles[b], detail: detail[b], late: b === "late", items: shown.filter((r) => bucketOf(r, now, s) === b) }))
        .filter((x) => x.items.length);
    }
  }
}

export function finished(doc: Doc, query = ""): Reminder[] {
  return doc.reminders
    .filter((r) => isLive(r) && r.completedAt !== null && matches(r, query, doc))
    .sort((a, b) => (ms(b.completedAt) ?? 0) - (ms(a.completedAt) ?? 0));
}

/** Set `placeId` to null for reminders whose place was deleted, so they are never lost. */
export function atPlaces(doc: Doc, query = ""): { placeId: string | null; items: Reminder[] }[] {
  const list = doc.reminders.filter((r) => isOpen(r) && r.place && matches(r, query, doc));
  const places = doc.places.filter(isLive);
  const groups: { placeId: string | null; items: Reminder[] }[] = places.map((p) => ({ placeId: p.id, items: list.filter((r) => r.place?.placeId === p.id) }));
  const lost = list.filter((r) => !places.some((p) => p.id === r.place?.placeId));
  return lost.length ? [...groups, { placeId: null, items: lost }] : groups;
}

export interface Row {
  digits: string;
  suffix: string;
  /** Under the time, when it isn't today. */
  day: string;
  away: string;
  late: boolean;
  snoozed: boolean;
  paused: boolean;
  facts: string[];
  claws: number;
  checklist: { done: number; total: number } | null;
  color: string | null;
  notes: string;
  /** The whole row as one sentence, for VoiceOver. */
  spoken: string;
}

export function row(r: Reminder, doc: Pick<Doc, "categories">, s: Settings, now: number): Row {
  // Once it's done, when you did it is worth more than when it was due.
  const t = ms(r.completedAt) ?? fireTime(r);
  const w = words(s);
  const late = t !== null && t <= now && !r.completedAt;
  const clock = t === null ? { digits: "", suffix: "" } : clockParts(minuteOfDay(t), s);
  const sameDay = t !== null && dayOf(t, s) === dayOf(now, s);
  const facts: string[] = [];
  if (r.pausedAt) facts.push("Paused");
  if (r.snoozedUntil && !r.completedAt) facts.push(r.snoozes > 1 ? `Snoozed ${r.snoozes} times` : "Snoozed");
  if (s["list.facts"]) {
    const repeat = sayRepeat(r.repeat, r.anchorAt, s, now);
    if (repeat) facts.push(repeat);
    if (r.rounds.on) facts.push(`${w.rounds} every ${sayDuration(r.rounds.everyMin)}`);
    // Only when it's different from everyone else's; otherwise every row says the same thing.
    if (r.nag.mode !== "default") {
      const plan = nagPlan(r.nag, s);
      facts.push(plan ? `${w.again} every ${sayDuration(plan.everyMs / 60_000)}` : `No ${w.nag.toLowerCase()}`);
    }
    if (r.headsUp.on) facts.push(`${w.headsUp} ${sayHeadsUp(r.headsUp)}`);
  }
  const list = isChecklist(r.notes) ? checklistProgress(r.notes) : null;
  const cat = doc.categories.find((c) => c.id === r.categoryId && isLive(c));
  const away = t !== null && s["list.away"] && !r.completedAt ? sayAway(t, now, s["list.exact"]) : "";
  const claws = s["list.claws"] && !r.completedAt ? nagsSoFar(r, s, now) : 0;
  return {
    ...clock,
    day: t === null || sameDay ? "" : sayDayShort(t, now, s),
    away,
    late,
    snoozed: r.snoozedUntil !== null,
    paused: r.pausedAt !== null,
    facts,
    claws,
    checklist: list,
    color: cat?.color ?? null,
    notes: s["list.notes"] && !list ? (r.notes.split("\n").find((l) => l.trim()) ?? "") : "",
    spoken: [r.title, t === null ? "no date" : `${r.completedAt ? "done " : ""}${sayWhen(t, now, s)}`, late ? sayAway(t as number, now) : "", ...facts, cat?.name ?? "", list ? `${list.done} of ${list.total} checked` : ""].filter(Boolean).join(", "),
  };
}

/** The number on the app icon. */
export function badgeCount(doc: Doc, s: Settings, now: number): number {
  const how = s["alerts.badge"];
  if (how === "none") return 0;
  return doc.reminders.filter((r) => {
    if (!isOpen(r) || r.pausedAt || (r.place && !r.place.firedAt)) return false;
    if (how === "open") return true;
    const b = bucketOf(r, now, s);
    return b === "late" || (how === "today" && b === "today");
  }).length;
}

/** How many are due on each day, by day number. Not counting `except`: that's the one being moved. */
export function dayLoad(reminders: readonly Reminder[], except?: string): Record<number, number> {
  const out: Record<number, number> = {};
  for (const r of reminders) {
    const t = isOpen(r) && !r.pausedAt && r.id !== except ? fireTime(r) : null;
    if (t !== null) out[dayNumber(t)] = (out[dayNumber(t)] ?? 0) + 1;
  }
  return out;
}

/** How many are late, for the number by the tab. A paused one isn't: you told it to wait. */
export const lateCount = (doc: Pick<Doc, "reminders">, now: number): number =>
  doc.reminders.reduce((n, r) => {
    const t = isOpen(r) && !r.pausedAt ? fireTime(r) : null;
    return t !== null && t <= now ? n + 1 : n;
  }, 0);

export interface Glance {
  late: number;
  today: number;
  next: { at: number; title: string; itemId: string } | null;
}

/** The one line at the top: how bad is it, and what's next. */
export function glance(doc: Doc, s: Settings, now: number): Glance {
  let late = 0;
  let today = 0;
  let next: Glance["next"] = null;
  for (const r of doc.reminders) {
    // A paused one isn't late: you told it to wait. The number on the app's icon says the same.
    if (!isOpen(r) || r.pausedAt) continue;
    const t = fireTime(r);
    if (t !== null && t <= now) late++;
    else if (t !== null && dayOf(t, s) === dayOf(now, s)) today++;
    const a = take(itemAlerts(r, s, now + 1), 1)[0];
    if (a && a.at < now + 366 * DAY && (!next || a.at < next.at)) next = { at: a.at, title: r.title, itemId: r.id };
  }
  return { late, today, next };
}
