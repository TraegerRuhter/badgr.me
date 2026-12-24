import { describe, expect, it } from "vitest";
import { alertsBetween } from "./engine";
import { dayLoad, lateCount } from "./list";
import { NO_ROUNDS, type Nag, newTimer } from "./model";
import { marksIn, marksOf, quietIn, snapTime, tapeAhead } from "./tape";
import { NOW, S, at, doc, rem } from "./test/kit";
import { DAY, HOUR, MIN, dayNumber, iso, setTimeZone } from "./time";
import { start } from "./timers";

const nag = (everyMin: number, times: number | null): Nag => ({ mode: "on", everyMin, times, escalate: "none", until: null });
const off: Nag = { ...nag(5, 1), mode: "off" };

describe("the tape", () => {
  it("has on it exactly what will ring, and when", () => {
    const d = doc([rem(at(14, 9), { nag: nag(5, 3) }), rem(at(14, 12), { nag: off, headsUp: { ...rem(null).headsUp, on: true, amount: 30, unit: "minutes" } }), rem(at(16, 9))]);
    const marks = marksIn(d, S(), NOW, NOW + 12 * HOUR);
    expect(marks.map((m) => [m.kind, (m.at - NOW) / MIN])).toEqual([["main", 60], ["nag", 65], ["nag", 70], ["nag", 75], ["heads", 210], ["main", 240]]);
    expect(marks.map((m) => m.at)).toEqual(alertsBetween(d, S(), NOW, NOW + 12 * HOUR).map((a) => a.at));
  });
  it("shows what you slept through, on the other side of now", () => {
    const marks = marksIn(doc([rem(at(14, 7), { nag: nag(20, 9) })]), S(), NOW - 2 * HOUR, NOW);
    expect(marks.map((m) => [m.kind, (m.at - NOW) / MIN])).toEqual([["main", -60], ["nag", -40], ["nag", -20], ["nag", 0]]);
  });
  it("has rounds, timers, and nothing that's done, paused or switched off", () => {
    const timer = start(newTimer(NOW, { seconds: 600, title: "Tea" }), NOW);
    const d = { ...doc([rem(at(14, 9), { nag: off, rounds: { ...NO_ROUNDS, on: true, everyMin: 60, end: "count", count: 3 } }), rem(at(14, 10), { completedAt: iso(NOW) }), rem(at(14, 10), { pausedAt: iso(NOW) })]), timers: [timer] };
    expect(marksIn(d, S(), NOW, NOW + 12 * HOUR).map((m) => [m.kind, (m.at - NOW) / MIN])).toEqual([["timer", 10], ["main", 60], ["main", 120], ["main", 180]]);
    expect(marksIn(d, S({ "alerts.paused": true }), NOW, NOW + 12 * HOUR)).toEqual([]);
  });
  it("skips what's for another day, but not the warning before it", () => {
    const far = rem(at(15, 9), { nag: off, headsUp: { ...rem(null).headsUp, on: true, amount: 1, unit: "days" } });
    expect(marksIn(doc([rem(at(15, 9)), far]), S(), NOW, NOW + 12 * HOUR).map((m) => [m.kind, m.id])).toEqual([["heads", far.id]]);
  });
  it("leaves the badgrs off when asked", () => {
    expect(marksIn(doc([rem(at(14, 9), { nag: nag(5, 3) })]), S(), NOW, NOW + 12 * HOUR, true).map((m) => m.kind)).toEqual(["main"]);
  });
  it("one that never stops doesn't stop the page", () => {
    const d = doc(Array.from({ length: 300 }, () => rem(at(1, 7), { nag: nag(1, null) })));
    const t0 = Date.now();
    const marks = marksIn(d, S(), NOW, NOW + DAY);
    expect(Date.now() - t0).toBeLessThan(1_500);
    expect(marks).toHaveLength(300 * 240);
    expect(marksOf(rem(at(1, 7), { nag: nag(1, null) }), S(), NOW, NOW + DAY, 10)).toHaveLength(10);
  });
  it("knows the quiet hours, over midnight and within a day", () => {
    const night = S({ "quiet.on": true, "quiet.from": 22 * 60, "quiet.to": 7 * 60 });
    expect(quietIn(night, NOW, NOW + DAY).map((q) => [(q.from - NOW) / HOUR, (q.to - NOW) / HOUR])).toEqual([[14, 23]]);
    // Starting in the middle of one.
    expect(quietIn(night, at(14, 23), at(15, 3))).toEqual([{ from: at(14, 23), to: at(15, 3) }]);
    expect(quietIn(S({ "quiet.on": true, "quiet.from": 13 * 60, "quiet.to": 14 * 60 }), NOW, NOW + 2 * DAY)).toHaveLength(2);
    expect(quietIn(S({ "quiet.on": true, "quiet.from": 60, "quiet.to": 60 }), NOW, NOW + DAY)).toEqual([]);
    expect(quietIn(S(), NOW, NOW + DAY)).toEqual([]);
  });
  it("knows them on the nights the clocks change", () => {
    setTimeZone("America/Los_Angeles");
    const night = S({ "quiet.on": true, "quiet.from": 22 * 60, "quiet.to": 7 * 60 });
    const spring = new Date("2027-03-13T12:00:00-08:00").getTime();
    const autumn = new Date("2027-11-06T12:00:00-07:00").getTime();
    expect(quietIn(night, spring, spring + DAY).map((q) => (q.to - q.from) / HOUR)).toEqual([8]);
    expect(quietIn(night, autumn, autumn + DAY).map((q) => (q.to - q.from) / HOUR)).toEqual([10]);
    setTimeZone(null);
  });
  it("lands on five minutes, and looks as far as it's told", () => {
    expect(snapTime(at(14, 9, 2) + 29_000)).toBe(at(14, 9, 0));
    expect(snapTime(at(14, 9, 3))).toBe(at(14, 9, 5));
    expect([tapeAhead(S()), tapeAhead(S({ "list.tape": "off" })), tapeAhead(S({ "list.tape": "24" }))]).toEqual([12 * HOUR, null, DAY]);
  });
});

describe("the counts", () => {
  it("counts each day once for each thing on it, and not the one being moved", () => {
    const list = [rem(at(14, 9), { id: "me" }), rem(at(14, 20)), rem(at(15, 9)), rem(null), rem(at(15, 9), { completedAt: iso(NOW) }), rem(at(15, 9), { pausedAt: iso(NOW) })];
    expect(dayLoad(list)).toEqual({ [dayNumber(at(14, 9))]: 2, [dayNumber(at(15, 9))]: 1 });
    expect(dayLoad(list, "me")).toEqual({ [dayNumber(at(14, 9))]: 1, [dayNumber(at(15, 9))]: 1 });
  });
  it("late is late: not later, not done, not paused", () => {
    expect(lateCount(doc([rem(at(14, 7)), rem(at(14, 8)), rem(at(14, 9)), rem(at(14, 7), { completedAt: iso(NOW) }), rem(at(14, 7), { pausedAt: iso(NOW) }), rem(null)]), NOW)).toBe(2);
  });
});
