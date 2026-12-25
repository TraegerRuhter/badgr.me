import { describe, expect, it } from "vitest";
import { itemAlerts, nextAlert, take } from "./engine";
import { mutes } from "./behave";
import { snoozeChoices, tomorrowMorning } from "./actions";
import { parseEntry } from "./parse";
import { sayAway, sayDay, sayDuration, sayNext, sayShort, sayThen } from "./say";
import { NOW, S, at, doc, rem } from "./test/kit";
import { DAY, HOUR, MIN } from "./time";

const s = S({ "time.clock": "12" });

describe("how long", () => {
  it.each([
    [0.5, "30 sec"], [1, "1 min"], [1.5, "1 min 30 sec"], [2.5, "2 min 30 sec"], [59.99, "59 min 59 sec"], [60, "1 hr"], [90, "1 hr 30 min"],
    [1439.9, "1 day"], [1440, "1 day"], [1500, "1 day 1 hr"], [2879, "2 days"], [14 * 1440, "2 weeks"], [15 * 1440, "15 days"],
  ])("%s min is %s", (m, text) => expect(sayDuration(m)).toBe(text));
  it("never rounds a timer: what you typed is what it says", () => {
    for (let sec = 1; sec < 3_600; sec++) {
      const m = /^(?:(\d+) min)?(?: ?(\d+) sec)?$/.exec(sayDuration(sec / 60));
      expect(Number(m?.[1] ?? 0) * 60 + Number(m?.[2] ?? 0)).toBe(sec);
    }
  });
  it("short, for keys", () => expect([5, 60, 90, 120, 1440].map(sayShort)).toEqual(["5m", "1h", "1h30", "2h", "1d"]));
});

describe("how far off", () => {
  it.each([
    [20_000, "in under a minute"], [5 * MIN, "in 5 min"], [5 * MIN - 1, "in 5 min"], [23 * HOUR, "in 23 hr"], [-20_000, "just now"], [-90_000, "1 min late"], [-36 * HOUR, "1 day late"],
  ])("%s ms", (gap, text) => expect(sayAway(NOW + gap, NOW)).toBe(text));
  it("agrees with the name of the day it's under", () => {
    // Monday 8 AM. Wednesday is in 2 days at breakfast and at bedtime.
    for (let h = 24; h < 24 * 7; h++) {
      const t = NOW + h * HOUR;
      const days = Math.round((new Date(t).setHours(12, 0, 0, 0) - new Date(NOW).setHours(12, 0, 0, 0)) / DAY);
      expect(sayAway(t, NOW)).toBe(`in ${days} day${days === 1 ? "" : "s"}`);
      expect(sayDay(t, NOW, s)).toBe(["Today", "Tomorrow", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][days] ?? "Mon Dec 21");
    }
  });
});

describe("what comes next, on the page that's ringing", () => {
  const weekly = rem(at(14, 7), { repeat: { ...rem(null).repeat, unit: "week", every: 1, days: [1] }, nag: { ...rem(null).nag, mode: "on", everyMin: 5, times: 2 } });
  const next = (now: number) => sayNext(nextAlert(weekly, s, now)!, now, s);
  it("another badgr, today, is just the time", () => expect(next(at(14, 7, 6))).toBe("Badgr again 7:10 AM"));
  it("the next time round names the day: the same clock time a week away is not a badgr", () => expect(next(at(14, 7, 30))).toBe("Next one Mon Dec 21 7:00 AM"));
  it("never says a time that has gone, without saying it's another day", () => {
    for (const a of take(itemAlerts(weekly, s, at(14, 7)), 12)) {
      const text = sayNext(a, at(14, 7, 30), s);
      if (a.at > at(15, 0)) expect(text).toMatch(/(Mon|Tue|day) /);
    }
    expect(sayThen(at(15, 7), NOW, s)).toBe("tomorrow 7:00 AM");
  });
});

describe("one in the morning, for someone whose day ends at three", () => {
  const owl = S({ "time.clock": "12", "time.rollover": 3 });
  const one = at(15, 1);
  const typed = (text: string, now: number, set = owl) => parseEntry(text, now, set, { categories: [], places: [] }).at;
  it("typing tomorrow gives what the list calls tomorrow", () => {
    expect(typed("call mom tomorrow 5pm", one)).toBe(at(15, 17));
    expect(sayDay(at(15, 17), one, owl)).toBe("Tomorrow");
    // And by the calendar, for everyone else.
    expect(typed("call mom tomorrow 5pm", one, s)).toBe(at(16, 17));
    expect(sayDay(at(16, 17), one, s)).toBe("Tomorrow");
  });
  it("so does the snooze, and it's never in the past", () => {
    expect(tomorrowMorning(one, owl)).toBe(at(15, owl["snooze.morning"] / 60));
    expect(tomorrowMorning(one, s)).toBe(at(16, s["snooze.morning"] / 60));
    for (let h = 0; h < 48; h++) for (const roll of [0, 1, 3, 6]) for (const morning of [240, 300, 480]) {
      const now = at(14, 0) + h * HOUR + 30 * MIN;
      const set = S({ "time.rollover": roll, "snooze.morning": morning });
      expect(tomorrowMorning(now, set)).toBeGreaterThan(now);
      expect(snoozeChoices(rem(now), now, set).every((c) => c.at > now)).toBe(true);
    }
  });
});

describe("the check-up owns up to every setting that keeps it quiet", () => {
  const d = doc([rem(at(14, 9))]);
  it("nothing to say when nothing is in the way", () => expect(mutes(d, S(), NOW)).toEqual([]));
  it.each([
    ["alerts.reminders", false], ["alerts.remindersSound", false], ["sound.melody", "none"], ["sound.volume", 0],
  ] as const)("%s", (key, value) => {
    expect(mutes(d, S({ [key]: value }), NOW)).toEqual([key]);
    // Off for something you don't have is no news.
    if (key !== "sound.volume") expect(mutes(doc([]), S({ [key]: value }), NOW)).toEqual([]);
  });
  it("quiet hours, while they last", () => {
    const set = S({ "quiet.on": true, "quiet.from": 22 * 60, "quiet.to": 7 * 60 });
    expect(mutes(d, set, at(14, 23))).toEqual(["quiet.on"]);
    expect(mutes(d, set, at(14, 12))).toEqual([]);
  });
});
