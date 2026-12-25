/**
 * The alert engine: the only place that decides when anything rings.
 *
 * The list, the editor's preview, the ringing screen, the iPhone's scheduled notifications and the
 * push server's queue are all views of what `itemAlerts` returns. If a preview says 9:05, that is
 * the same number the phone was given.
 */
import { finish, fireTime, isAuto } from "./actions";
import type { Doc, Nag, Reminder, Timer } from "./model";
import { isLive, isOpen } from "./model";
import type { Settings } from "./settings";
import { DAY, HOUR, MIN, SEC, addDays, atMinute, endOfDay, minuteOfDay, ms } from "./time";
import { timerEvents, viewTimer } from "./timers";

export type AlertKind = "heads" | "main" | "round" | "nag" | "place" | "timer" | "timerNag" | "step" | "refill";

export interface Alert {
  /** Stable for the same alarm at the same time, different for any other. */
  key: string;
  at: number;
  kind: AlertKind;
  type: "reminder" | "timer" | "app";
  itemId: string;
  /** Which nag this is, from 1. 0 for anything that isn't one. */
  nag: number;
  /** How fed up the voice should be. */
  level: number;
  /** Which round of the day, from 0. */
  round: number;
  /** The occurrence it belongs to. */
  due: number;
  /** Shown without sound: quiet hours. */
  hushed: boolean;
  step?: number;
}

export interface NagPlan {
  everyMs: number;
  times: number | null;
  tighten: boolean;
  louder: boolean;
  until: number | null;
}

/** What a reminder's nagging comes to once Settings has had its say. Null = it rings once. */
export function nagPlan(nag: Nag, s: Settings): NagPlan | null {
  const own = nag.mode !== "default";
  if (own ? nag.mode === "off" : !s["nag.on"]) return null;
  const times = own ? nag.times : s["nag.times"] === 0 ? null : s["nag.times"];
  if (times !== null && times <= 0) return null;
  const escalate = own ? nag.escalate : s["nag.escalate"];
  return {
    everyMs: Math.max(1, own ? nag.everyMin : s["nag.every"]) * MIN,
    times,
    tighten: escalate === "tighten" || escalate === "both",
    louder: escalate === "louder" || escalate === "both",
    until: own ? ms(nag.until) : null,
  };
}

/** Nag times after `start`, soonest first. Skips straight past ones before `from`. */
export function* nagTimes(start: number, plan: NagPlan, s: Settings, from = -Infinity): Generator<{ at: number; n: number }> {
  const floor = s["nag.floor"] * SEC;
  const shrink = s["nag.shrink"];
  let gap = plan.everyMs;
  let at = start;
  for (let n = 1; plan.times === null || n <= plan.times; n++) {
    if (plan.tighten) gap = Math.min(gap, Math.max(floor, gap * shrink));
    const settled = !plan.tighten || gap <= floor || shrink >= 1;
    if (settled && at + gap < from) {
      // The gap has stopped changing: jump instead of counting through days of ignored nags.
      let jump = Math.floor((from - at) / gap) - 1;
      if (plan.times !== null) jump = Math.min(jump, plan.times - n);
      if (jump > 0) {
        at += jump * gap;
        n += jump;
      }
    }
    at += gap;
    if (plan.until !== null && at > plan.until) return;
    yield { at, n };
  }
}

/** The window a time falls into, or null when it's fine to make noise. */
export function quietEnd(at: number, s: Settings): number | null {
  if (!s["quiet.on"]) return null;
  const from = s["quiet.from"];
  const to = s["quiet.to"];
  if (from === to) return null;
  const m = minuteOfDay(at);
  if (from < to) return m >= from && m < to ? atMinute(at, to) : null;
  if (m >= from) return atMinute(addDays(at, 1), to);
  return m < to ? atMinute(at, to) : null;
}

const LEAD = { minutes: MIN, hours: HOUR, days: DAY, weeks: 7 * DAY } as const;

export function headsUpAt(r: Reminder): number | null {
  const due = ms(r.dueAt);
  if (!r.headsUp.on || due === null || r.place) return null;
  const { amount, unit } = r.headsUp;
  // Days by the calendar, so "1 day before" is the same time yesterday even over a clock change.
  if (unit === "days") return addDays(due, -amount);
  if (unit === "weeks") return addDays(due, -7 * amount);
  return due - amount * LEAD[unit];
}

/** No two rings of a series are ever further apart than this. */
function stride(r: Reminder): number {
  const n = Math.max(1, r.repeat.every);
  const step = { none: Infinity, hour: n * HOUR, day: n * DAY, week: n * 7 * DAY, month: (n * 31 + 7) * DAY, year: n * 366 * DAY }[r.repeat.unit];
  const run = !r.rounds.on || r.rounds.end === "day" ? 0 : r.rounds.end === "duration" ? r.rounds.durationMin * MIN : r.rounds.count * r.rounds.everyMin * MIN;
  return step + run + 2 * DAY;
}

/**
 * The occurrences ahead: the one in hand, then whatever would ring without anyone touching it.
 * One that has been ignored for months goes straight to the last ring or two before `from`,
 * instead of stepping through every one of them each time anybody asks.
 */
function* occurrences(r: Reminder, s: Settings, from: number): Generator<Reminder> {
  let cur = r;
  let ahead = 0;
  const { end, endDate } = r.repeat;
  const jumps = r.repeat.unit !== "none" && r.repeat.from === "schedule" && end !== "count";
  const near = jumps ? Math.min(from, end === "date" && endDate ? endOfDay(ms(endDate) ?? 0) : Infinity) - stride(r) : -Infinity;
  const skipping: Settings = { ...s, "repeat.late": "skip", "repeat.lateRounds": "skip" };
  for (let i = 0; i < 60_000; i++) {
    yield cur;
    if (cur.place || cur.repeat.end === "now" && !cur.rounds.on) return;
    const at = fireTime(cur);
    if (at === null || (at >= from && ++ahead > 2_000)) return;
    // "After I finish" can't be known in advance.
    if (!isAuto(cur)) {
      if (cur.rounds.on && cur.rounds.mode === "after") return;
      if (cur.repeat.unit !== "none" && cur.repeat.from === "done" && !cur.rounds.on) return;
    }
    const far = at < near ? finish(cur, near, skipping) : null;
    let next = far && !far.completedAt ? far : finish(cur, at, s, true);
    // Snoozed past the next one or two: those are behind us by the time it rings.
    while (!next.completedAt && (fireTime(next) ?? Infinity) <= at) next = finish(next, at, s, true);
    if (next.completedAt) return;
    const sameRun = next.roundBase !== null;
    if (!isAuto(cur) && !sameRun && (s["repeat.ignored"] === "wait" || cur.repeat.from === "done")) return;
    cur = next;
  }
}

/** Two sorted streams into one. */
function* merge(a: Generator<Alert>, b: Generator<Alert>): Generator<Alert> {
  let x = a.next();
  let y = b.next();
  while (!x.done || !y.done) {
    if (y.done || (!x.done && x.value.at <= y.value.at)) {
      yield x.value as Alert;
      x = a.next();
    } else {
      yield y.value;
      y = b.next();
    }
  }
}

const alertKey = (id: string, tag: string, at: number): string => `${id}|${tag}|${at.toString(36)}`;

/** Heads-ups only. Their own stream, because a long one can come before the alarm that precedes it. */
function* rawHeads(r: Reminder, s: Settings, from: number): Generator<Alert> {
  if (!r.headsUp.on || !r.headsUp.show) return;
  let first = true;
  for (const cur of occurrences(r, s, from)) {
    const at = headsUpAt(cur);
    if (at !== null && at >= from && cur.roundIndex === 0 && !(first && r.snoozedUntil)) {
      yield { key: alertKey(r.id, "heads", at), at, kind: "heads", type: "reminder", itemId: r.id, nag: 0, level: 0, round: 0, due: ms(cur.dueAt) ?? at, hushed: false };
    }
    first = false;
  }
}

/** The alarms and their nags. Each occurrence's nags stop when the next one takes over. */
function* rawAlarms(r: Reminder, s: Settings, from: number, plan: NagPlan | null): Generator<Alert> {
  const used = s["nag.snoozeCounts"] ? r.snoozes : 0;
  const offset = { gentle: -2, standard: 0, savage: 3 }[s["voice.tone"]];
  let first = true;
  const list = occurrences(r, s, from);
  let step = list.next();
  while (!step.done) {
    const cur = step.value;
    step = list.next();
    const at = fireTime(cur);
    if (at === null) return;
    const after = step.done ? Infinity : (fireTime(step.value) ?? Infinity);
    const snoozes = first ? r.snoozes : 0;
    const base = { type: "reminder" as const, itemId: r.id, due: ms(cur.place ? cur.place.firedAt : cur.dueAt) ?? at, round: cur.roundIndex, hushed: false };
    if (at >= from) {
      const kind = cur.place ? "place" : cur.roundIndex > 0 && !(first && r.snoozedUntil) ? "round" : "main";
      yield { ...base, key: alertKey(r.id, kind, at), at, kind, nag: 0, level: Math.max(0, snoozes + (snoozes ? offset : 0)) };
    }
    const left = plan && plan.times !== null ? plan.times - (first ? used : 0) : null;
    if (plan && (left === null || left > 0) && after > from) {
      for (const { at: t, n } of nagTimes(at, { ...plan, times: left }, s, from)) {
        if (t >= after) break;
        if (t >= from) yield { ...base, key: alertKey(r.id, "nag", t), at: t, kind: "nag", nag: n, level: Math.max(0, snoozes + n + offset) };
      }
    }
    first = false;
  }
}

/** Everything a reminder would do with `at >= from`, in order, before quiet hours. */
function* rawReminder(r: Reminder, s: Settings, from: number): Generator<Alert> {
  if (!isOpen(r) || r.pausedAt || !(r.place ? s["alerts.places"] : s["alerts.reminders"])) return;
  const auto = isAuto(r);
  if (auto && !s["alerts.auto"]) return;
  const nags = r.place ? s["alerts.placesNag"] : s["alerts.remindersNag"];
  const silent = (function* (): Generator<Alert> {})();
  yield* merge(rawHeads(r, s, from), r.show ? rawAlarms(r, s, from, nags && !auto ? nagPlan(r.nag, s) : null) : silent);
}

function* rawTimer(t: Timer, s: Settings, from: number): Generator<Alert> {
  if (!s["alerts.timers"] || !isLive(t)) return;
  const events = timerEvents(t);
  for (const e of events) {
    if (e.at < from) continue;
    const kind = e.kind === "finish" ? "timer" : "step";
    yield { key: `${t.id}|${kind}|${e.at.toString(36)}`, at: e.at, kind, type: "timer", itemId: t.id, nag: 0, level: 0, round: e.loop, due: e.at, hushed: false, step: e.step };
  }
  const end = events[events.length - 1];
  if (!s["alerts.timersNag"] || !end || end.kind !== "finish" || t.run.ackAt !== null) return;
  const gap = s["timers.nagEvery"] * MIN;
  for (let n = Math.max(1, Math.ceil((from - end.at) / gap)); ; n++) {
    const at = end.at + n * gap;
    yield { key: `${t.id}|timerNag|${at.toString(36)}`, at, kind: "timerNag", type: "timer", itemId: t.id, nag: n, level: n, round: 0, due: end.at, hushed: false };
  }
}

/** Quiet hours, applied once, here, so previews and phones agree about them. Timers always ring. */
function* hush(source: Generator<Alert>, r: Reminder, s: Settings): Generator<Alert> {
  // The practice alarm says "in 10 seconds", at two in the morning too.
  if (!s["quiet.on"] || (r.priority === 3 && s["quiet.urgent"]) || r.source === "test") {
    yield* source;
    return;
  }
  const hold = s["quiet.how"] === "hold";
  let waiting: Alert | null = null;
  let held = 0;
  let letOut = -Infinity;
  for (const a of source) {
    const end = quietEnd(a.at, s);
    if (waiting && a.at >= waiting.at) {
      yield waiting;
      letOut = waiting.at;
      waiting = null;
    }
    // The one that was held has only just rung. Nagging about it in the same breath is two alarms for one thing.
    if (a.kind === "nag" && a.at - letOut < MIN) continue;
    if (end === null) {
      yield a;
    } else if (!hold) {
      yield { ...a, hushed: true };
    } else if (a.kind !== "nag") {
      // The last thing it wanted to say overnight is the one worth hearing at 7:00.
      waiting = { ...a, at: end, key: `${a.itemId}|held|${end.toString(36)}` };
    }
    // Relentless nagging through a whole night of silence still has to end somewhere.
    if (end !== null && ++held > 20_000) break;
  }
  if (waiting) yield waiting;
}

/** All of an item's alarms with `at >= from`, in order. May never end: take what you need. */
export function* itemAlerts(item: Reminder | Timer, s: Settings, from: number): Generator<Alert> {
  if (s["alerts.paused"]) return;
  if ("dueAt" in item) {
    // Held alarms can come from before `from`, so look back one quiet window.
    const back = s["quiet.on"] && s["quiet.how"] === "hold" ? from - DAY : from;
    for (const a of hush(rawReminder(item, s, back), item, s)) if (a.at >= from) yield a;
  } else {
    yield* rawTimer(item, s, from);
  }
}

export function take<T>(source: Iterable<T>, n: number): T[] {
  const out: T[] = [];
  if (n <= 0) return out;
  for (const x of source) {
    out.push(x);
    if (out.length >= n) break;
  }
  return out;
}

/** The next time an item makes itself known, or null if it won't. */
export function nextAlert(item: Reminder | Timer, s: Settings, now: number): Alert | null {
  return take(itemAlerts(item, s, now + 1), 1)[0] ?? null;
}

/** Alarms in `(after, upTo]`: what the clock on the page has just gone past. */
export function alertsBetween(doc: Doc, s: Settings, after: number, upTo: number, cap = 200): Alert[] {
  const out: Alert[] = [];
  for (const item of [...doc.reminders, ...doc.timers]) {
    let n = 0;
    for (const a of itemAlerts(item, s, after + 1)) {
      if (a.at > upTo || ++n > cap) break;
      out.push(a);
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** How many times it has already nagged about this occurrence. The claw marks. */
export function nagsSoFar(r: Reminder, s: Settings, now: number): number {
  const at = fireTime(r);
  if (!isOpen(r) || r.pausedAt || at === null || at > now || isAuto(r)) return 0;
  const plan = nagPlan(r.nag, s);
  if (!plan) return 0;
  // Nags swallowed by quiet hours never happened, so then they have to be counted one by one.
  const held = s["quiet.on"] && s["quiet.how"] === "hold" && !(r.priority === 3 && s["quiet.urgent"]);
  const letOut = held ? quietEnd(at, s) : null;
  const heard = (t: number) => quietEnd(t, s) === null && !(letOut !== null && t >= letOut && t - letOut < MIN);
  let n = 0;
  let looked = 0;
  for (const t of nagTimes(at, plan, s, held ? undefined : now - plan.everyMs - 1)) {
    if (t.at > now || ++looked > 3_000) break;
    n = held ? n + (heard(t.at) ? 1 : 0) : t.n;
  }
  return n;
}

/** Whether what rang is still waiting on you. */
export function isWaiting(a: Pick<Alert, "type" | "itemId">, doc: Doc, now: number): boolean {
  if (a.type === "timer") {
    const t = doc.timers.find((x) => x.id === a.itemId && isLive(x));
    return !!t && t.run.ackAt === null && t.run.startedAt !== null && viewTimer(t, now).state === "finished";
  }
  const r = doc.reminders.find((x) => x.id === a.itemId);
  const at = r && isOpen(r) && !r.pausedAt ? fireTime(r) : null;
  return at !== null && at <= now;
}

/**
 * Whether a notification still says something true. One about Tuesday's pills, found in the pile on
 * Wednesday, must not finish Wednesday's when its Done is pressed.
 */
export function stillStands(a: Pick<Alert, "type" | "itemId" | "due">, doc: Doc, now: number): boolean {
  if (a.type === "app") return false;
  if (isWaiting(a, doc, now)) return true;
  if (a.type === "timer") return false;
  const r = doc.reminders.find((x) => x.id === a.itemId);
  // A heads-up, before the time itself.
  return !!r && isOpen(r) && !r.pausedAt && !r.snoozedUntil && ms(r.dueAt) === a.due && now < a.due;
}

/** iOS drops anything past this many pending notifications, silently. */
export const IOS_LIMIT = 64;

export interface Plan {
  alerts: Alert[];
  /** When the first alarm that didn't fit would have rung. Null when they all did. */
  until: number | null;
}

/**
 * What to hand to a phone that only holds 64 alarms.
 *
 * Every item gets its next real alarm before anything gets a nag. Filling up soonest-first instead
 * let one ignored every-minute reminder take all 64 places, and tomorrow's 9:00 was never set.
 */
export function planAlerts(doc: Doc, s: Settings, now: number, limit = IOS_LIMIT): Plan {
  const slots = Math.min(limit, s["alerts.slots"]);
  const perItem = s["nag.budget"];
  const must: Alert[] = [];
  const nice: Alert[] = [];
  const soonest = (a: Alert, b: Alert) => a.at - b.at;
  let missing = Infinity;
  const leave = (a: Alert | undefined) => {
    if (a) missing = Math.min(missing, a.at);
  };
  // Past this there are already enough sooner ones, so there's no need to look.
  let horizon = Infinity;
  const soft = (a: Alert) => a.kind === "nag" || a.kind === "timerNag" || a.kind === "heads";
  const calm: Settings = { ...s, "alerts.remindersNag": false, "alerts.placesNag": false, "alerts.timersNag": false };

  for (const item of [...doc.reminders, ...doc.timers]) {
    let nags = 0;
    let mains = 0;
    /** Where its share of nags ran out. */
    let spent: number | null = null;
    /** False when there's no point looking any further. */
    const real = (a: Alert): boolean => {
      if (mains && a.at > horizon) {
        leave(a);
        return false;
      }
      (mains++ ? nice : must).push(a);
      return mains <= slots;
    };
    for (const a of itemAlerts(item, s, now + 1)) {
      if (!soft(a)) {
        if (!real(a)) break;
      } else if (++nags <= perItem && a.at <= horizon) nice.push(a);
      else {
        leave(a);
        spent = a.at;
        break;
      }
    }
    // A nag every minute until it's done is 1,440 of them before tomorrow's alarm. Look past them all.
    if (spent !== null) for (const a of itemAlerts(item, calm, spent)) if (!soft(a) && !real(a)) break;
    if (nice.length > slots * 4) {
      leave(nice.sort(soonest).splice(slots)[0]);
      horizon = nice[slots - 1].at;
    }
  }

  must.sort(soonest);
  nice.sort(soonest);
  const tight = missing < Infinity || must.length + nice.length > slots;
  const room = slots - (tight && s["alerts.refill"] ? 1 : 0);
  leave(must[room]);
  leave(nice[Math.max(0, room - must.length)]);
  const chosen = [...must.slice(0, room), ...nice.slice(0, Math.max(0, room - must.length))];
  const until = missing < Infinity ? missing : null;

  if (until !== null && s["alerts.refill"] && chosen.length) {
    // It rings in place of the first one that's missing. Any later and there's a hole nobody hears about.
    const at = Math.max(until, now + MIN);
    chosen.push({ key: `app|refill|${at.toString(36)}`, at, kind: "refill", type: "app", itemId: "", nag: 0, level: 0, round: 0, due: at, hushed: false });
  }
  return { alerts: chosen.sort(soonest), until };
}
