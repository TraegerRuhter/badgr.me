import { afterEach, expect, it } from "vitest";
import { parts, setTimeZone } from "./time";

afterEach(() => setTimeZone(null));

const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY = 86_400_000;

// Half-hour and three-quarter-hour zones, one that shifts by half an hour, one that shifts for a month, and one that skipped a day.
it.each(["America/Los_Angeles", "Europe/London", "Australia/Lord_Howe", "Pacific/Chatham", "Asia/Kathmandu", "Africa/Casablanca", "Pacific/Apia", "America/St_Johns", "UTC"])(
  "the clock in %s, remembered, is the clock asked for, right up to every change",
  (zone) => {
    const asked = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" });
    const straight = (t: number): string => {
      const o = Object.fromEntries(asked.formatToParts(t).map((p) => [p.type, p.value]));
      return [o.year, o.month, o.day, Number(o.hour) % 24, Number(o.minute), Number(o.second), o.weekday].join(" ");
    };
    const ours = (t: number): string => {
      const p = parts(t);
      return [p.y, p.mo + 1, p.d, p.h, p.mi, p.s, NAMES[p.dow]].join(" ");
    };
    const offset = (t: number): number => {
      const p = parts(t);
      return Date.UTC(p.y, p.mo, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000;
    };
    setTimeZone(zone);
    for (const year of [1975, 2011, 2026, 2027, 2040]) {
      let last = Date.UTC(year, 0, 1);
      for (let t = last; t < Date.UTC(year + 1, 0, 1); t += DAY) {
        expect(ours(t + 12_345_678)).toBe(straight(t + 12_345_678));
        if (offset(t) !== offset(last)) {
          // Halve the day until the second it changes, then look on both sides of it.
          let [a, b] = [last, t];
          while (b - a > 1000) {
            const mid = Math.floor((a + b) / 2000) * 1000;
            if (offset(mid) === offset(a)) a = mid;
            else b = mid;
          }
          for (const x of [a - 1000, a, a + 999, b, b + 1, b + 60_000]) expect(ours(x)).toBe(straight(x));
        }
        last = t;
      }
    }
  },
);
