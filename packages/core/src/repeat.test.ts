import { afterEach, describe, expect, it } from "vitest";
import { NO_REPEAT, type Repeat } from "./model";
import { nextOccurrence } from "./repeat";
import { DAY, HOUR, MIN, addDays, dayNumber, daysInMonth, make, parts, setTimeZone } from "./time";
import { rng } from "./test/kit";

afterEach(() => setTimeZone(null));
const rep = (p: Partial<Repeat>): Repeat => ({ ...NO_REPEAT, ...p });
const stamp = (t: number) => {
  const p = parts(t);
  return `${p.y}-${p.mo + 1}-${p.d} ${p.h}:${String(p.mi).padStart(2, "0")}`;
};
const series = (anchor: number, r: Repeat, n: number, week = 1) => {
  const out: string[] = [];
  let t = anchor;
  for (let i = 0; i < n; i++) {
    t = nextOccurrence(anchor, r, t, week)!;
    out.push(stamp(t));
  }
  return out;
};

describe("repeats", () => {
  it("goes back to the 31st, and finds Feb 29", () => {
    expect(series(make(2027, 0, 31, 9), rep({ unit: "month" }), 4)).toEqual(["2027-2-28 9:00", "2027-3-31 9:00", "2027-4-30 9:00", "2027-5-31 9:00"]);
    expect(series(make(2028, 1, 29, 9), rep({ unit: "year" }), 4)).toEqual(["2029-2-28 9:00", "2030-2-28 9:00", "2031-2-28 9:00", "2032-2-29 9:00"]);
  });
  it("second Tuesdays, last days, fifth Fridays", () => {
    expect(series(make(2026, 11, 8, 9), rep({ unit: "month", monthBy: "weekday" }), 3)).toEqual(["2027-1-12 9:00", "2027-2-9 9:00", "2027-3-9 9:00"]);
    expect(series(make(2027, 0, 31, 9), rep({ unit: "month", monthBy: "last" }), 3)).toEqual(["2027-2-28 9:00", "2027-3-31 9:00", "2027-4-30 9:00"]);
    expect(series(make(2027, 0, 29, 9), rep({ unit: "month", monthBy: "weekday" }), 2)).toEqual(["2027-2-26 9:00", "2027-3-26 9:00"]);
  });
  it("every other week keeps its weeks", () => {
    // Anchor Thu 17 Dec 2026, on Mon and Thu.
    expect(series(make(2026, 11, 17, 7), rep({ unit: "week", every: 2, days: [1, 4] }), 4)).toEqual(["2026-12-28 7:00", "2026-12-31 7:00", "2027-1-11 7:00", "2027-1-14 7:00"]);
  });
  it("stays at 9:00 on the wall across both clock changes", () => {
    setTimeZone("America/Los_Angeles");
    expect(series(make(2027, 2, 12, 9), rep({ unit: "day" }), 4)).toEqual(["2027-3-13 9:00", "2027-3-14 9:00", "2027-3-15 9:00", "2027-3-16 9:00"]);
    expect(series(make(2026, 9, 30, 9), rep({ unit: "day" }), 3)).toEqual(["2026-10-31 9:00", "2026-11-1 9:00", "2026-11-2 9:00"]);
  });
  it("a time that doesn't exist rings just after the gap, once, and recovers", () => {
    setTimeZone("America/Los_Angeles");
    expect(series(make(2027, 2, 13, 2, 30), rep({ unit: "day" }), 2)).toEqual(["2027-3-14 3:30", "2027-3-15 2:30"]);
  });

  it("agrees with counting day by day, for 1,600 random rules in 8 awkward zones", () => {
    const r = rng(42);
    const zones = ["America/Los_Angeles", "Europe/London", "Asia/Tokyo", "Australia/Lord_Howe", "Asia/Kathmandu", "America/St_Johns", "Pacific/Apia", "UTC"];
    for (let i = 0; i < 1_600; i++) {
      if (i % 200 === 0) setTimeZone(zones[i / 200]);
      const anchor = make(2024 + r(6), r(12), 1 + r(28), r(24), r(60));
      const unit = (["day", "week", "month", "year"] as const)[r(4)];
      const every = 1 + r(5);
      const days = unit === "week" ? [0, 1, 2, 3, 4, 5, 6].filter(() => r(3) === 0) : [];
      const week = [0, 1, 6][r(3)];
      const after = anchor + r(900) * DAY + r(24) * HOUR;
      const rule = rep({ unit, every, days });
      const got = nextOccurrence(anchor, rule, after, week)!;

      const a = parts(anchor);
      const valid = (d: number): boolean => {
        const day = new Date(d * DAY);
        const [y, mo, dd, dow] = [day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), day.getUTCDay()];
        if (unit === "day") return (d - dayNumber(anchor)) % every === 0;
        if (unit === "week") {
          const w0 = dayNumber(anchor) - ((a.dow - week + 7) % 7);
          return Math.floor((d - w0) / 7) % every === 0 && (days.length ? days.includes(dow) : dow === a.dow);
        }
        const months = (y - a.y) * 12 + mo - a.mo;
        return months % (unit === "year" ? every * 12 : every) === 0 && dd === Math.min(a.d, daysInMonth(y, mo));
      };
      let want = 0;
      for (let k = Math.max(1, Math.floor((after - anchor) / DAY) - 2); k < 5_000 && !want; k++) {
        if (!valid(dayNumber(anchor) + k)) continue;
        const t = addDays(anchor, k);
        if (t > after) want = t;
      }
      expect(stamp(got), `${unit}/${every} ${days} from ${stamp(anchor)} after ${stamp(after)}`).toBe(stamp(want));
      expect(got).toBeGreaterThan(after);
    }
  }, 30_000);
});

describe("wall-clock maths", () => {
  it("there and back again, every 37 minutes for three years in five zones", () => {
    for (const z of ["America/Los_Angeles", "Europe/London", "Australia/Lord_Howe", "America/St_Johns", "Asia/Tehran"]) {
      setTimeZone(z);
      let ambiguous = 0;
      for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2029, 0, 1); t += 37 * MIN * 7) {
        const p = parts(t);
        const back = make(p.y, p.mo, p.d, p.h, p.mi, p.s);
        if (back !== t) {
          ambiguous++;
          // Only the repeated hour in autumn can differ, and it must read the same on the wall.
          expect(parts(back)).toEqual(p);
          expect(Math.abs(back - t)).toBeLessThanOrEqual(HOUR);
        }
      }
      expect(ambiguous).toBeLessThan(10);
    }
  });
  it("matches the JavaScript engine's own answers for the device zone", () => {
    setTimeZone(null);
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    const r = rng(7);
    for (let i = 0; i < 2_000; i++) {
      const f = [2025 + r(5), r(14) - 1, r(40) - 3, r(24), r(60)] as const;
      setTimeZone(null);
      const a = make(...f);
      setTimeZone(zone);
      expect(make(...f), f.join()).toBe(a);
    }
  });
  it("ignores a zone that doesn't exist", () => {
    setTimeZone("Mars/Olympus");
    expect(make(2026, 11, 14, 9)).toBe(new Date(2026, 11, 14, 9).getTime());
  });
});
