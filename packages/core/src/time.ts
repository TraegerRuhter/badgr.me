/**
 * Wall-clock maths. Everything the app shows or schedules goes through `parts` and `make`, so the
 * time-zone override moves the whole app at once, and daylight saving is handled in one place.
 */

export const SEC = 1_000;
export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export interface Parts {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
  dow: number;
}

let zone: string | null = null;
let zoned: Intl.DateTimeFormat | null = null;
/** How far that zone is from Greenwich, every six hours that were asked about. Asking the calendar takes a hundred times longer than remembering. */
const offsets = new Map<number, number>();
const SPAN = 6 * HOUR;

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** `null` follows the device. An unknown zone is ignored rather than breaking every date in the app. */
export function setTimeZone(next: string | null): void {
  offsets.clear();
  zone = next && isTimeZone(next) ? next : null;
  zoned = zone
    ? new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      })
    : null;
}

function askOffset(calendar: Intl.DateTimeFormat, ms: number): number {
  const o: Record<string, string> = {};
  for (const p of calendar.formatToParts(ms)) o[p.type] = p.value;
  return Date.UTC(Number(o.year), Number(o.month) - 1, Number(o.day), Number(o.hour) % 24, Number(o.minute), Number(o.second)) - Math.floor(ms / 1000) * 1000;
}
function offsetMark(calendar: Intl.DateTimeFormat, n: number): number {
  let off = offsets.get(n);
  if (off === undefined) {
    if (offsets.size > 5_000) offsets.clear();
    off = askOffset(calendar, n * SPAN);
    offsets.set(n, off);
  }
  return off;
}
/** The same at both ends, so the same all the way between. Otherwise the clocks change in there, and that moment is asked for by itself. */
function offsetIn(calendar: Intl.DateTimeFormat, ms: number): number {
  const n = Math.floor(ms / SPAN);
  const off = offsetMark(calendar, n);
  return off === offsetMark(calendar, n + 1) ? off : askOffset(calendar, ms);
}

export function parts(ms: number): Parts {
  if (!zoned) {
    const t = new Date(ms);
    return {
      y: t.getFullYear(),
      mo: t.getMonth(),
      d: t.getDate(),
      h: t.getHours(),
      mi: t.getMinutes(),
      s: t.getSeconds(),
      dow: t.getDay(),
    };
  }
  const t = new Date(ms + offsetIn(zoned, ms));
  return {
    y: t.getUTCFullYear(),
    mo: t.getUTCMonth(),
    d: t.getUTCDate(),
    h: t.getUTCHours(),
    mi: t.getUTCMinutes(),
    s: t.getUTCSeconds(),
    dow: t.getUTCDay(),
  };
}

function offsetAt(ms: number): number {
  const p = parts(ms);
  return Date.UTC(p.y, p.mo, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}

/**
 * Wall-clock fields to epoch ms. Out-of-range fields roll over (day 32, month 12).
 *
 * In a spring-forward gap the time does not exist, so it lands after the gap (2:30 becomes 3:30),
 * the same as the JS engine does for the device's own zone. In the autumn overlap it takes the
 * first of the two.
 */
export function make(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  if (!zone) return new Date(y, mo, d, h, mi, s).getTime();
  const wall = Date.UTC(y, mo, d, h, mi, s);
  const before = offsetAt(wall - DAY);
  const after = offsetAt(wall + DAY);
  const early = wall - Math.max(before, after);
  const late = wall - Math.min(before, after);
  if (offsetAt(early) === wall - early) return early;
  if (offsetAt(late) === wall - late) return late;
  // Neither reading exists: we are inside the gap. Using the offset from before it pushes past it.
  return wall - before;
}

/** Days since the epoch, by the calendar on the wall. */
export function dayNumber(ms: number): number {
  const p = parts(ms);
  return Math.round(Date.UTC(p.y, p.mo, p.d) / DAY);
}

export function startOfDay(ms: number): number {
  const p = parts(ms);
  return make(p.y, p.mo, p.d);
}

export function endOfDay(ms: number): number {
  const p = parts(ms);
  return make(p.y, p.mo, p.d + 1) - 1;
}

export function addDays(ms: number, n: number): number {
  const p = parts(ms);
  return make(p.y, p.mo, p.d + n, p.h, p.mi, p.s);
}

export function daysInMonth(y: number, mo: number): number {
  return new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
}

/** Clamps to the target month's last day. Call it from the series' anchor, never from a clamped result. */
export function addMonths(ms: number, n: number): number {
  const p = parts(ms);
  const total = p.mo + n;
  const y = p.y + Math.floor(total / 12);
  const mo = ((total % 12) + 12) % 12;
  return make(y, mo, Math.min(p.d, daysInMonth(y, mo)), p.h, p.mi, p.s);
}

/** Same calendar day as `ms`, at a minute of the day (450 = 7:30). */
export function atMinute(ms: number, minuteOfDay: number): number {
  const p = parts(ms);
  return make(p.y, p.mo, p.d, Math.floor(minuteOfDay / 60), minuteOfDay % 60);
}

export function minuteOfDay(ms: number): number {
  const p = parts(ms);
  return p.h * 60 + p.mi;
}

export function floorMinute(ms: number): number {
  return Math.floor(ms / MIN) * MIN;
}

export function nextWholeHour(ms: number): number {
  const p = parts(ms);
  return make(p.y, p.mo, p.d, p.h + 1);
}

/** Leading blanks as null, whole weeks, starting on `weekStart`. */
export function monthGrid(year: number, month: number, weekStart: number): (number | null)[] {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const cells: (number | null)[] = Array((first - weekStart + 7) % 7).fill(null);
  for (let d = 1; d <= daysInMonth(year, month); d++) cells.push(d);
  while (cells.length % 7) cells.push(null);
  return cells;
}

export const iso = (ms: number): string => new Date(ms).toISOString();
/** The day, for the name of a file: 2026-12-23, by the clock on the wall and not the one in Greenwich. */
export const fileDay = (now: number): string => {
  const p = parts(now);
  return `${p.y}-${String(p.mo + 1).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
};
/** A stamp for a change made now. Always later than the last one, even on a phone whose clock was set back: the newest stamp wins. */
export const stampAfter = (now: number, before: string | null | undefined): string => iso(Math.max(now, (ms(before) ?? 0) + 1));

export function ms(value: string | null | undefined): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}
