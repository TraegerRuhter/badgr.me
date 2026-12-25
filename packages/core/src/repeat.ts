/** When a repeating reminder comes round again. Always worked out from the anchor, never from the last result. */
import type { Repeat } from "./model";
import { DAY, HOUR, addDays, addMonths, dayNumber, daysInMonth, make, parts } from "./time";

const every = (r: Repeat): number => Math.max(1, Math.floor(r.every) || 1);

function nthWeekday(y: number, mo: number, dow: number, nth: number): number {
  const first = new Date(Date.UTC(y, mo, 1)).getUTCDay();
  const day = 1 + ((dow - first + 7) % 7) + (nth - 1) * 7;
  // A fifth Friday that isn't there becomes the last one.
  return day <= daysInMonth(y, mo) ? day : day - 7;
}

/** The nth month step from the anchor, on the right day. */
function monthStep(anchor: number, months: number, by: Repeat["monthBy"]): number {
  if (by === "date") return addMonths(anchor, months);
  const a = parts(anchor);
  const total = a.mo + months;
  const y = a.y + Math.floor(total / 12);
  const mo = ((total % 12) + 12) % 12;
  const d = by === "last" ? daysInMonth(y, mo) : nthWeekday(y, mo, a.dow, Math.ceil(a.d / 7));
  return make(y, mo, d, a.h, a.mi, a.s);
}

/** The first occurrence strictly after `after`, or null when it doesn't repeat. */
export function nextOccurrence(anchor: number, r: Repeat, after: number, weekStart = 1): number | null {
  const n = every(r);
  switch (r.unit) {
    case "none":
      return null;
    case "hour": {
      const step = n * HOUR;
      return anchor + Math.max(1, Math.floor((after - anchor) / step) + 1) * step;
    }
    case "day": {
      let k = Math.max(1, Math.floor((dayNumber(after) - dayNumber(anchor)) / n));
      while (addDays(anchor, k * n) <= after) k++;
      return addDays(anchor, k * n);
    }
    case "week": {
      const a = parts(anchor);
      const days = r.days.length ? [...new Set(r.days)] : [a.dow];
      // Day number of the start of the anchor's week, so "every 2 weeks" keeps its phase.
      const week0 = dayNumber(anchor) - ((a.dow - weekStart + 7) % 7);
      let day = Math.max(dayNumber(anchor), dayNumber(after));
      for (let guard = 0; guard < n * 7 + 14; guard++, day++) {
        const weeks = Math.floor((day - week0) / 7);
        if (weeks % n !== 0) {
          // Jump to the start of the next week that counts.
          day = week0 + (weeks + (n - (weeks % n))) * 7 - 1;
          continue;
        }
        const dow = new Date(day * DAY).getUTCDay();
        if (!days.includes(dow)) continue;
        const t = addDays(anchor, day - dayNumber(anchor));
        if (t > after && t > anchor) return t;
      }
      return addDays(anchor, n * 7);
    }
    case "month":
    case "year": {
      const months = r.unit === "year" ? n * 12 : n;
      const by = r.unit === "year" ? "date" : r.monthBy;
      const a = parts(anchor);
      const b = parts(after);
      let k = Math.max(1, Math.floor(((b.y - a.y) * 12 + b.mo - a.mo) / months));
      while (monthStep(anchor, k * months, by) <= after) k++;
      return monthStep(anchor, k * months, by);
    }
  }
}
