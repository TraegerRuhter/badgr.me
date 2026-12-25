/** What happens to a reminder when you do something to it. Pure: old one in, new one out. */
import { resetChecklist } from "./checklist";
import type { Reminder } from "./model";
import { nextOccurrence } from "./repeat";
import type { Settings } from "./settings";
import { DAY, HOUR, MIN, addDays, atMinute, dayNumber, endOfDay, floorMinute, iso, ms, nextWholeHour, parts } from "./time";

/** When it will actually ring next: the snooze if there is one, else the time it was set for. */
export function fireTime(r: Reminder): number | null {
  if (r.place) return ms(r.place.firedAt) === null ? null : (ms(r.snoozedUntil) ?? ms(r.place.firedAt));
  return ms(r.snoozedUntil) ?? ms(r.dueAt);
}

/**
 * Every time on the clock for one run of rounds, starting at `base`. "Rest of the day" really does
 * stop at midnight, so a 23:30 start gives one round, not a run into tomorrow.
 */
export function roundTimes(base: number, r: Reminder["rounds"], cap = 500): number[] {
  const gap = roundGap(r);
  return Array.from({ length: Math.min(cap, roundCount(base, r)) }, (_, i) => base + i * gap);
}
const roundGap = (r: Reminder["rounds"]): number => Math.round(Math.max(1, r.everyMin) * MIN);
/** How many a run holds. Worked out, not counted: every minute for a day is 1,440 of them. */
function roundCount(base: number, r: Reminder["rounds"]): number {
  if (r.end === "count") return Math.max(1, Math.floor(r.count));
  const last = r.end === "day" ? endOfDay(base) : base + Math.max(0, r.durationMin) * MIN;
  return Math.floor((last - base) / roundGap(r)) + 1;
}

function nextRound(r: Reminder, due: number, now: number, s: Settings): { at: number; index: number } | null {
  if (!r.rounds.on) return null;
  const base = ms(r.roundBase) ?? due;
  if (r.rounds.mode === "clock") {
    const after = s["repeat.lateRounds"] === "skip" ? Math.max(due, now) : due;
    const index = Math.max(0, Math.floor((after - base) / roundGap(r.rounds)) + 1);
    return index < roundCount(base, r.rounds) ? { at: base + index * roundGap(r.rounds), index } : null;
  }
  const index = r.roundIndex + 1;
  const at = Math.max(now, due) + Math.max(1, r.rounds.everyMin) * MIN;
  if (r.rounds.end === "count" && index >= r.rounds.count) return null;
  if (r.rounds.end === "duration" && at > base + r.rounds.durationMin * MIN) return null;
  if (r.rounds.end === "day" && dayNumber(at) !== dayNumber(base)) return null;
  return { at, index };
}

/** Whether it finishes itself when it rings. */
export function isAuto(r: Reminder): boolean {
  if (r.place) return false;
  return (r.repeat.unit !== "none" && r.repeat.auto) || (r.rounds.on && r.rounds.mode === "clock" && r.rounds.auto);
}

const settled = { snoozedUntil: null, snoozes: 0 } as const;

/**
 * Finish the occurrence in hand. Moves to the next round, or the next repeat, or to Done.
 * `each` overrides the late-repeat setting; the engine uses it to look ahead one step at a time.
 */
export function finish(r: Reminder, now: number, s: Settings, each = false): Reminder {
  if (r.completedAt) return r;

  if (r.place) {
    if (!r.place.again) return { ...r, ...settled, completedAt: iso(now), doneCount: r.doneCount + 1 };
    return {
      ...r,
      ...settled,
      place: { ...r.place, firedAt: null },
      doneCount: r.doneCount + 1,
      notes: s["repeat.uncheck"] ? resetChecklist(r.notes) : r.notes,
    };
  }

  const due = ms(r.dueAt);
  if (due !== null) {
    const look = each ? { ...s, "repeat.lateRounds": "each" as const } : s;
    const round = nextRound(r, due, now, look);
    if (round) {
      return { ...r, ...settled, dueAt: iso(round.at), roundBase: iso(ms(r.roundBase) ?? due), roundIndex: round.index, doneCount: r.doneCount + 1 };
    }

    const rep = r.repeat;
    if (rep.unit !== "none" && rep.end !== "now") {
      const start = ms(r.slotAt) ?? due;
      const anchor = ms(r.anchorAt) ?? start;
      const week = Number(s["time.weekStart"]);
      let next: number | null;
      if (rep.from === "done") {
        // Same time of day, counted from the day it was finished.
        const p = parts(anchor);
        const from = rep.unit === "hour" ? now : atMinute(now, p.h * 60 + p.mi);
        next = nextOccurrence(from, { ...rep, days: [] }, Math.max(from, now), week);
      } else {
        const skip = !each && s["repeat.late"] === "skip";
        next = nextOccurrence(anchor, rep, skip ? Math.max(start, now) : start, week);
      }
      const left = rep.end === "count" ? (rep.left ?? rep.endCount) - 1 : rep.left;
      const over =
        next === null ||
        (rep.end === "count" && (left ?? 0) <= 0) ||
        (rep.end === "date" && rep.endDate !== null && next > endOfDay(ms(rep.endDate) ?? 0));
      if (!over && next !== null) {
        return {
          ...r,
          ...settled,
          dueAt: iso(next),
          slotAt: iso(next),
          roundBase: null,
          roundIndex: 0,
          repeat: { ...rep, left },
          doneCount: r.doneCount + 1,
          notes: s["repeat.uncheck"] ? resetChecklist(r.notes) : r.notes,
        };
      }
    }
  }
  return { ...r, ...settled, completedAt: iso(now), roundBase: null, roundIndex: 0, doneCount: r.doneCount + 1 };
}

/** Put a finished one back on the list, as it was. */
export function reopen(r: Reminder): Reminder {
  return { ...r, ...settled, completedAt: null, place: r.place ? { ...r.place, firedAt: null } : null };
}

/** Only the ring moves. The schedule stays put, so a daily 9:00 is still a daily 9:00. */
export function snoozeUntil(r: Reminder, until: number): Reminder {
  return { ...r, snoozedUntil: iso(until), snoozes: r.snoozes + 1 };
}

export const snoozeMinutes = (r: Reminder, s: Settings): number => r.snoozeMin ?? s["snooze.minutes"];

export interface SnoozeChoice {
  id: string;
  at: number;
  minutes: number | null;
  name: "usual" | "for" | "hour" | "tonight" | "tomorrow";
}

export function tomorrowMorning(now: number, s: Settings): number {
  const at = atMinute(addDays(now - s["time.rollover"] * HOUR, 1), s["snooze.morning"]);
  return at > now ? at : atMinute(addDays(now, 1), s["snooze.morning"]);
}

/** What the snooze buttons offer right now. Two that would land on the same minute are one. */
export function snoozeChoices(r: Reminder, now: number, s: Settings): SnoozeChoice[] {
  const usual = snoozeMinutes(r, s);
  const all: SnoozeChoice[] = [{ id: "usual", name: "usual", minutes: usual, at: now + usual * MIN }];
  for (const m of s["snooze.choices"]) all.push({ id: `m${m}`, name: "for", minutes: m, at: now + m * MIN });
  if (s["snooze.hour"]) {
    let at = nextWholeHour(now);
    if (at - now < 5 * MIN) at += HOUR;
    all.push({ id: "hour", name: "hour", minutes: null, at });
  }
  const tonight = atMinute(now, s["snooze.evening"]);
  if (tonight - now > 15 * MIN) all.push({ id: "tonight", name: "tonight", minutes: null, at: tonight });
  all.push({ id: "tomorrow", name: "tomorrow", minutes: null, at: tomorrowMorning(now, s) });
  const taken = new Set<number>();
  return all.filter((c) => !taken.has(floorMinute(c.at)) && taken.add(floorMinute(c.at)));
}

/**
 * The nudge buttons. Days move by the calendar, so 9:00 stays 9:00 across a clock change.
 * Pushing something late forward counts from now, unless Settings says otherwise.
 */
export function nudge(r: Reminder, minutes: number, now: number, s: Settings): Reminder {
  const due = ms(r.snoozedUntil) ?? ms(r.dueAt);
  const fresh = floorMinute(now);
  const late = due === null || due < fresh;
  const base = due === null || (minutes > 0 && late && s["list.nudgeFrom"] === "now") ? fresh : due;
  const at = minutes % 1440 === 0 ? addDays(base, minutes / 1440) : base + minutes * MIN;
  const moved = at - (due ?? at);
  const anchor = ms(r.anchorAt);
  const series = s["list.nudgeSeries"] || r.repeat.unit === "none";
  const roundBase = ms(r.roundBase);
  return {
    ...r,
    dueAt: iso(at),
    snoozedUntil: null,
    anchorAt: series || anchor === null ? iso(at) : r.anchorAt,
    slotAt: series || anchor === null ? iso(at) : r.slotAt,
    roundBase: roundBase === null ? null : iso(roundBase + moved),
  };
}

/** Set by hand in the editor: this is the new start of the series. */
export function setDue(r: Reminder, at: number | null): Reminder {
  const dueAt = at === null ? null : iso(at);
  return { ...r, dueAt, anchorAt: dueAt, slotAt: dueAt, snoozedUntil: null, roundBase: null, roundIndex: 0 };
}

/** Rounds that began earlier today, joined at the next one: just as if the ones before it had been done. */
export function joinRounds(r: Reminder, began: number, at: number): Reminder {
  return { ...setDue(r, began), dueAt: iso(at), roundBase: iso(began), roundIndex: Math.round((at - began) / roundGap(r.rounds)) };
}

export function togglePause(r: Reminder, now: number): Reminder {
  return { ...r, pausedAt: r.pausedAt ? null : iso(now) };
}

/** Someone crossed the edge of a place. */
export function crossed(r: Reminder, now: number): Reminder {
  return r.place ? { ...r, place: { ...r.place, firedAt: iso(now) }, ...settled } : r;
}

/** Everything that finishes itself and has already rung, brought up to date. `at` is when it last did. */
export function catchUp(r: Reminder, now: number, s: Settings): { row: Reminder; at: number } {
  let cur = r;
  let last = now;
  for (let i = 0; i < 10_000; i++) {
    const at = fireTime(cur);
    if (cur.completedAt || cur.deletedAt || cur.pausedAt || !isAuto(cur) || at === null || at > now) break;
    const next = finish(cur, at, s, true);
    // A long absence: once we know it repeats, jump rather than step through years of it.
    const far = !next.completedAt && now - at >= 30 * DAY;
    cur = far ? finish(cur, now, { ...s, "repeat.late": "skip", "repeat.lateRounds": "skip" }) : next;
    last = far ? now : at;
  }
  return { row: cur, at: last };
}
