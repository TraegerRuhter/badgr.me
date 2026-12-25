/** Every date, duration and description the app shows. One formatter each, so two screens can't disagree. */
import { fireTime, roundTimes } from "./actions";
import { itemAlerts, take, type Alert, type NagPlan } from "./engine";
import type { HeadsUp, Reminder, Repeat, Rounds, Timer } from "./model";
import type { Settings } from "./settings";
import { HOUR, MIN, addDays, dayNumber, ms, parts } from "./time";

const pad = (n: number): string => String(n).padStart(2, "0");
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
export const shortDay = (dow: number): string => DAY_NAMES[dow].slice(0, 3);
export const shortMonth = (mo: number): string => MONTH_NAMES[mo].slice(0, 3);

let device24: boolean | null = null;
/** Asked once. It takes as long as everything else about a row together. */
let locale24: boolean | null = null;
/** For the app to say what the phone is set to; otherwise it is read from the locale. */
export function setDevice24h(value: boolean | null): void {
  device24 = value;
}
export function uses24h(s: Pick<Settings, "time.clock">): boolean {
  if (s["time.clock"] !== "auto") return s["time.clock"] === "24";
  if (device24 !== null) return device24;
  locale24 ??= /^h2/.test(new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hourCycle ?? "");
  return locale24;
}

type ClockSettings = Pick<Settings, "time.clock" | "time.zero">;

/** The two halves separately, so a list can set the digits big and the AM small. */
export function clockParts(minute: number, s: ClockSettings): { digits: string; suffix: string } {
  const h = Math.floor(minute / 60);
  const m = pad(minute % 60);
  if (uses24h(s)) return { digits: `${s["time.zero"] ? pad(h) : h}:${m}`, suffix: "" };
  const h12 = h % 12 || 12;
  return { digits: `${s["time.zero"] ? pad(h12) : h12}:${m}`, suffix: h < 12 ? "AM" : "PM" };
}
export function sayMinute(minute: number, s: ClockSettings): string {
  const { digits, suffix } = clockParts(minute, s);
  return suffix ? `${digits} ${suffix}` : digits;
}
export function sayTime(t: number, s: ClockSettings): string {
  const p = parts(t);
  return sayMinute(p.h * 60 + p.mi, s);
}

/** "Mon Dec 14", in the order Settings asks for; the year only when it isn't this one. */
export function sayDate(t: number, now: number, s: Pick<Settings, "time.order">, withDay = true): string {
  const p = parts(t);
  const year = p.y !== parts(now).y;
  const date =
    s["time.order"] === "iso"
      ? `${year ? `${p.y}-` : ""}${pad(p.mo + 1)}-${pad(p.d)}`
      : s["time.order"] === "dm"
        ? `${p.d} ${shortMonth(p.mo)}${year ? ` ${p.y}` : ""}`
        : `${shortMonth(p.mo)} ${p.d}${year ? `, ${p.y}` : ""}`;
  return withDay ? `${shortDay(p.dow)} ${date}` : date;
}

/** Which day it counts as, once "today ends at 3 AM" is taken into account. */
export const dayOf = (t: number, s: Pick<Settings, "time.rollover">): number => dayNumber(t - s["time.rollover"] * HOUR);

/** The date `n` nights from now: at 1 AM, for someone whose day ends at 3, tomorrow is the one the sun is about to come up on. */
export const addNights = (now: number, n: number, s: Pick<Settings, "time.rollover">): number => addDays(now - s["time.rollover"] * HOUR, n);

export function sayDay(t: number, now: number, s: Pick<Settings, "time.order" | "time.rollover">): string {
  const d = dayOf(t, s) - dayOf(now, s);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "Yesterday";
  if (d > 1 && d < 7) return DAY_NAMES[parts(t - s["time.rollover"] * HOUR).dow];
  return sayDate(t, now, s);
}

type WhenSettings = Pick<Settings, "time.clock" | "time.zero" | "time.order" | "time.rollover">;
export const sayWhen = (t: number, now: number, s: WhenSettings): string => `${sayDay(t, now, s)} ${sayTime(t, s)}`;
/** The same, inside a sentence: "tomorrow 7:00 PM", and nothing at all for today. */
export function sayThen(t: number, now: number, s: WhenSettings): string {
  const day = sayDay(t, now, s);
  if (day === "Today") return sayTime(t, s);
  return `${/^(Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : day} ${sayTime(t, s)}`;
}
/** Short enough for the column under the time. */
export function sayDayShort(t: number, now: number, s: Pick<Settings, "time.order" | "time.rollover">): string {
  const day = sayDay(t, now, s);
  const d = dayOf(t, s) - dayOf(now, s);
  return d > 1 && d < 7 ? day.slice(0, 3) : d >= 7 || d < -1 ? sayDate(t, now, s, false) : day;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "9 min", "1 min 30 sec", "1 hr 30 min", "2 days 3 hr". At most two parts. */
export function sayDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes * 60));
  if (total < 60) return `${total} sec`;
  if (total < 3_600 && total % 60) return `${Math.floor(total / 60)} min ${total % 60} sec`;
  const mins = Math.round(total / 60);
  if (mins < 60) return `${mins} min`;
  if (mins < 1440) {
    const m = mins % 60;
    return `${Math.floor(mins / 60)} hr${m ? ` ${m} min` : ""}`;
  }
  let days = Math.floor(mins / 1440);
  let hours = Math.round((mins % 1440) / 60);
  if (hours === 24) {
    days += 1;
    hours = 0;
  }
  if (!hours && days % 7 === 0 && days >= 14) return plural(days / 7, "week");
  return `${plural(days, "day")}${hours ? ` ${hours} hr` : ""}`;
}

/** Compact, for buttons and tight rows: "5m", "1h", "1d". */
export function sayShort(minutes: number): string {
  if (minutes % 1440 === 0) return `${minutes / 1440}d`;
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  return minutes > 60 ? `${Math.floor(minutes / 60)}h${minutes % 60}` : `${minutes}m`;
}

/** "in 2 hr" or "3 hr late". Rounded so it never says "in 0 min" about something still to come. */
export function sayAway(t: number, now: number, exact = false): string {
  const gap = t - now;
  const size = Math.abs(gap);
  if (exact && size < HOUR) {
    const sec = Math.floor(size / 1000);
    const text = `${Math.floor(sec / 60)}:${pad(sec % 60)}`;
    return gap >= 0 ? `in ${text}` : `${text} late`;
  }
  if (size < MIN) return gap > 0 ? "in under a minute" : "just now";
  const mins = gap > 0 ? Math.ceil(size / MIN) : Math.floor(size / MIN);
  // Ahead, count the nights: what's under "Wednesday" on a Monday is in 2 days, whatever the hour.
  const rough = mins < 60 ? mins : mins < 1440 ? (mins < 600 ? mins : Math.round(mins / 60) * 60) : (gap > 0 ? Math.max(1, dayNumber(t) - dayNumber(now)) : Math.floor(mins / 1440)) * 1440;
  return gap > 0 ? `in ${sayDuration(rough)}` : `${sayDuration(rough)} late`;
}

/** Stopwatch digits: 4:05, 1:04:05, 2d 1:04:05. Counts down to 0:00 at the end, not a second early. */
export function sayClock(msLeft: number, opts: { up?: boolean; tenths?: boolean } = {}): string {
  const x = Math.max(0, msLeft);
  const sec = opts.up || opts.tenths ? Math.floor(x / 1000) : Math.ceil(x / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const core = h || d ? `${h}:${pad(m)}:${pad(sec % 60)}` : `${m}:${pad(sec % 60)}`;
  return `${d ? `${d}d ` : ""}${core}${opts.tenths ? `.${Math.floor((x % 1000) / 100)}` : ""}`;
}

/* ------------------------------------------------------------------ names */

export interface Words {
  /** What the rings after the first are called: "No badgrs". */
  nag: string;
  /** The same, before "every 5 min". */
  again: string;
  rounds: string;
  headsUp: string;
  snooze: string;
  sound: string;
  queue: string;
  auto: string;
}
const WORDS: Record<Settings["voice.words"], Words> = {
  badgr: { nag: "Badgrs", again: "Badgr", rounds: "Rounds", headsUp: "Heads-up", snooze: "Snooze", sound: "Sound", queue: "Queue", auto: "Finishes itself" },
  alarmed: { nag: "Nag-Me", again: "Nag-Me", rounds: "DayMinder", headsUp: "Pre-Alarm", snooze: "Actionable Snooze", sound: "Melody", queue: "Timer Queue", auto: "AutoComplete" },
};
export const words = (s: Pick<Settings, "voice.words">): Words => WORDS[s["voice.words"]];

/* ----------------------------------------------------------- descriptions */

const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

function joinDays(days: readonly number[], weekStart: number): string {
  const order = [...new Set(days)].sort((a, b) => ((a - weekStart + 7) % 7) - ((b - weekStart + 7) % 7));
  if (order.length === 7) return "every day";
  if ([...order].sort().join() === "1,2,3,4,5") return "weekdays";
  if ([...order].sort().join() === "0,6") return "weekends";
  return order.map(shortDay).join(", ");
}

/** "Every 2 weeks on Mon, Thu", "Every month on the last day, 3 left". Null when it doesn't. */
export function sayRepeat(r: Repeat, anchorAt: string | null, s: Settings, now: number): string | null {
  if (r.unit === "none") return null;
  const n = Math.max(1, r.every);
  const a = parts(ms(anchorAt) ?? now);
  let text: string;
  if (r.unit === "week") {
    const days = r.days.length ? r.days : [a.dow];
    const list = joinDays(days, Number(s["time.weekStart"]));
    text = n === 1 ? (list === "every day" ? "Every day" : list === "weekdays" ? "Weekdays" : list === "weekends" ? "Weekends" : `Every ${days.length === 1 ? DAY_NAMES[days[0]] : list}`) : `Every ${n} weeks on ${list}`;
  } else {
    text = n === 1 ? `Every ${r.unit}` : `Every ${n} ${r.unit}s`;
    if (r.unit === "month") {
      text += r.monthBy === "last" ? " on the last day" : r.monthBy === "weekday" ? ` on the ${ordinal(Math.ceil(a.d / 7))} ${DAY_NAMES[a.dow]}` : ` on the ${ordinal(a.d)}`;
    }
  }
  if (r.from === "done") text += " after I finish";
  if (r.end === "now") text += ", last one";
  if (r.end === "count") text += `, ${r.left ?? r.endCount} left`;
  if (r.end === "date" && r.endDate) text += ` until ${sayDate(ms(r.endDate) ?? now, now, s, false)}`;
  return text;
}

/** "Every 5 min, 6 times", "Every 5 min until it's done", "Rings once". */
export function sayNag(plan: NagPlan | null): string {
  if (!plan) return "Rings once";
  const how = plan.tighten && plan.louder ? ", closer and louder" : plan.tighten ? ", closer each time" : plan.louder ? ", getting louder" : "";
  return `Every ${sayDuration(plan.everyMs / MIN)}${plan.times === null ? " until it’s done" : `, ${plural(plan.times, "time")}`}${how}`;
}

export function sayRounds(r: Rounds): string {
  if (!r.on) return "Off";
  const gap = `Every ${sayDuration(r.everyMin)}`;
  const span = r.end === "count" ? `, ${plural(r.count, "time")}` : r.end === "duration" ? ` for ${sayDuration(r.durationMin)}` : " until midnight";
  return `${gap}${span}${r.mode === "after" ? ", after I finish each" : ""}`;
}

export const sayHeadsUp = (h: HeadsUp): string => (h.on ? `${h.amount} ${h.amount === 1 ? h.unit.slice(0, -1) : h.unit} before` : "Off");

export interface Preview {
  /** Times to show, already worded. */
  times: string[];
  more: number | "endless" | null;
  sentence: string;
}

/** What this reminder is about to do, straight from the engine. */
export function preview(r: Reminder, s: Settings, now: number, show = 4): Preview {
  if (r.pausedAt) return { times: [], more: null, sentence: "Paused. It won’t ring." };
  if (s["alerts.paused"]) return { times: [], more: null, sentence: "Everything is paused in Settings, so this won’t ring." };
  if (r.place && !r.place.firedAt) return { times: [], more: null, sentence: `Rings when you ${r.place.trigger === "arrive" ? "get there" : "leave"}.` };
  const at = fireTime(r);
  if (at === null) return { times: [], more: null, sentence: "No time set, so it just sits on the list." };
  const PEEK = 60;
  const found = take(itemAlerts(r, s, now + 1), PEEK);
  if (!found.length) {
    return { times: [], more: null, sentence: at <= now ? "That time has passed and it has no badgrs left, so it won’t ring." : "Its alerts are switched off, so it won’t ring." };
  }
  let lastDay = dayOf(now, s);
  const times = found.slice(0, show).map((a) => {
    const day = dayOf(a.at, s);
    const text = day === lastDay ? sayTime(a.at, s) : sayThen(a.at, now, s);
    lastDay = day;
    return text;
  });
  const more = found.length >= PEEK ? "endless" : found.length > show ? found.length - show : null;
  const tail = more === "endless" ? " and on it goes" : more ? ` and ${more} more` : "";
  return { times, more, sentence: `Rings ${times.join(", ")}${tail}` };
}

/** What comes if you leave it: another badgr, or not until the next time round. Always with the day, if that isn't today. */
export const sayNext = (a: Alert, now: number, s: Settings): string => `${a.kind === "nag" ? `${words(s).again} again` : "Next one"} ${sayThen(a.at, now, s)}`;

/** Every round of the day, worded. */
export function roundPreview(r: Reminder, s: Settings, now: number): string[] {
  const base = ms(r.roundBase) ?? ms(r.dueAt) ?? now;
  return roundTimes(base, r.rounds, 60).map((t) => sayTime(t, s));
}

export function sayTimer(t: Timer, s: Settings): string {
  const x = t.loops > 1 ? ` × ${t.loops}` : "";
  if (t.kind === "down") return `${sayDuration(t.seconds / 60)}${x}`;
  if (t.kind === "queue") return `${plural(t.steps.length, "step")}, ${sayDuration(t.steps.reduce((n, q) => n + q.seconds, 0) / 60)}${x}`;
  return t.since ? `since ${sayWhen(ms(t.since) ?? 0, Date.now(), s)}` : "stopwatch";
}

const usesFeet = (s: Pick<Settings, "places.units">, deviceIsUS: boolean): boolean => s["places.units"] === "us" || (s["places.units"] === "auto" && deviceIsUS);
export const sayDistance = (meters: number, s: Pick<Settings, "places.units">, deviceIsUS = true): string => {
  if (usesFeet(s, deviceIsUS)) {
    const feet = meters * 3.28084;
    return feet < 1000 ? `${Math.round(feet / 10) * 10} ft` : `${(meters / 1609.344).toFixed(meters < 16093 ? 1 : 0)} mi`;
  }
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
};
/** What someone typed, back into metres. A bare number is in feet or metres, whichever they're shown. */
export function readDistance(text: string, s: Pick<Settings, "places.units">, deviceIsUS = true): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?|[.,]\d+)\s*([a-z']*)/i.exec(text.replace(/(\d),(?=\d{3}\b)/g, "$1"));
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  const unit = m[2].toLowerCase();
  if (/^mi/.test(unit)) return n * 1609.344;
  if (/^k/.test(unit)) return n * 1000;
  if (/^(f|')/.test(unit)) return n / 3.28084;
  if (/^m/.test(unit)) return n;
  return usesFeet(s, deviceIsUS) ? n / 3.28084 : n;
}


