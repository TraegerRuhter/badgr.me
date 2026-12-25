import { describe, expect, it } from "vitest";
import { type Timer, newTimer } from "./model";
import { acknowledge, addTime, pause, reset, skip, start, timerEvents, viewTimer } from "./timers";
import { itemAlerts, take } from "./engine";
import { NOW, S, rng } from "./test/kit";
import { DAY, MIN, SEC, iso } from "./time";

const down = (p: Partial<Timer> = {}) => newTimer(NOW, { seconds: 300, ...p });
const queue = (p: Partial<Timer> = {}) => newTimer(NOW, { kind: "queue", steps: [60, 30, 90].map((seconds, i) => ({ id: `${i}`, title: `s${i}`, seconds })), ...p });
const v = (t: Timer, ms: number) => viewTimer(t, NOW + ms);

describe("countdowns", () => {
  it("run, pause, carry on, finish", () => {
    let t = start(down(), NOW);
    t = pause(t, NOW + MIN);
    expect([v(t, 9 * MIN).state, v(t, 9 * MIN).leftMs]).toEqual(["paused", 4 * MIN]);
    t = start(t, NOW + 10 * MIN);
    expect(v(t, 14 * MIN - 1).state).toBe("running");
    expect(v(t, 14 * MIN).state).toBe("finished");
  });
  it("starting a running one changes nothing; starting a finished one starts over", () => {
    const t = start(down(), NOW);
    expect(start(t, NOW + MIN)).toBe(t);
    expect(v(start(t, NOW + 6 * MIN), 6 * MIN).leftMs).toBe(5 * MIN);
  });
  it("won't start with nothing on the clock", () => expect(v(start(down({ seconds: 0 }), NOW), 0).state).toBe("ready"));
  it("+ before starting changes it; + after the end buys more time", () => {
    expect(addTime(down(), MIN, NOW).seconds).toBe(360);
    const more = addTime(start(down(), NOW), MIN, NOW + 8 * MIN);
    expect([v(more, 8 * MIN).state, v(more, 8 * MIN).leftMs]).toEqual(["running", MIN]);
  });
  it("can't be pushed below zero", () => {
    const t = addTime(start(down(), NOW), -10 * MIN, NOW + MIN);
    expect(v(t, MIN).state).toBe("finished");
  });
  it("loops", () => {
    const t = start(down({ seconds: 60, loops: 3 }), NOW);
    expect([v(t, 90 * SEC).loop, v(t, 90 * SEC).shownMs, v(t, 180 * SEC).state]).toEqual([1, 30 * SEC, "finished"]);
    expect(timerEvents(t).map((e) => [e.kind, (e.at - NOW) / SEC])).toEqual([["step", 60], ["step", 120], ["finish", 180]]);
  });
});

describe("queues", () => {
  it("know their step at any moment, through loops", () => {
    const t = start(queue({ loops: 2 }), NOW);
    expect([0, 59, 60, 89, 90, 179, 180, 240, 359].map((s) => [v(t, s * SEC).loop, v(t, s * SEC).step])).toEqual([[0, 0], [0, 0], [0, 1], [0, 1], [0, 2], [0, 2], [1, 0], [1, 1], [1, 2]]);
    expect(v(t, 360 * SEC).state).toBe("finished");
  });
  it("skip goes to the start of the next step, running or not", () => {
    const t = skip(start(queue(), NOW), NOW + 10 * SEC);
    expect([v(t, 10 * SEC).step, v(t, 10 * SEC).shownMs]).toEqual([1, 30 * SEC]);
    const p = skip(pause(start(queue(), NOW), NOW + 5 * SEC), NOW + 5 * SEC);
    expect([v(p, 99 * SEC).state, v(p, 99 * SEC).step]).toEqual(["paused", 1]);
    const last = skip(skip(skip(start(queue(), NOW), NOW), NOW), NOW);
    expect(v(last, 0).state).toBe("finished");
  });
  it("one that waits for you, waits", () => {
    let t = start(queue({ handsFree: false }), NOW);
    expect(timerEvents(t).map((e) => (e.at - NOW) / SEC)).toEqual([60]);
    expect([v(t, 10 * MIN).state, v(t, 10 * MIN).step, v(t, 10 * MIN).finishAt]).toEqual(["waiting", 0, null]);
    t = skip(t, NOW + 10 * MIN);
    expect([v(t, 10 * MIN).state, v(t, 10 * MIN).step, v(t, 10 * MIN).shownMs]).toEqual(["running", 1, 30 * SEC]);
    t = skip(t, NOW + 11 * MIN);
    expect(timerEvents(t).map((e) => e.kind)).toEqual(["finish"]);
    expect(v(t, 11 * MIN + 90 * SEC).state).toBe("finished");
  });
  it("copes with empty and zero-length steps", () => {
    expect(v(start(queue({ steps: [] }), NOW), 0).state).toBe("ready");
    const z = start(queue({ steps: [{ id: "a", title: "", seconds: 0 }, { id: "b", title: "", seconds: 10 }] }), NOW);
    expect([v(z, 0).step, v(z, 10 * SEC).state]).toEqual([1, "finished"]);
  });
});

describe("count-ups", () => {
  it("count from the date you gave, pause, and carry on", () => {
    let t = start(newTimer(NOW, { kind: "up", since: iso(NOW - 2 * DAY) }), NOW);
    expect(v(t, MIN).shownMs).toBe(2 * DAY + MIN);
    t = pause(t, NOW + MIN);
    t = start(t, NOW + DAY);
    expect(v(t, DAY + MIN).shownMs).toBe(2 * DAY + 2 * MIN);
    expect(v(reset(t, NOW + DAY), DAY).shownMs).toBe(0);
  });
});

describe("the view and the alarms agree", () => {
  it("for 2,000 random timers put through random handling", () => {
    const r = rng(99);
    for (let i = 0; i < 2_000; i++) {
      let t: Timer = r(2) ? down({ seconds: 1 + r(400), loops: 1 + r(3) }) : queue({ loops: 1 + r(3), handsFree: r(2) === 0, steps: Array.from({ length: 1 + r(5) }, (_, k) => ({ id: `${k}`, title: "", seconds: r(90) })) });
      let now = NOW;
      for (let k = 0; k < 8; k++) {
        t = [start, start, pause, skip, (x: Timer, n: number) => addTime(x, 30_000, n), (x: Timer) => x][r(6)](t, now);
        now += r(120) * SEC;
      }
      const a = viewTimer(t, now);
      expect(a.leftMs).toBeGreaterThanOrEqual(0);
      expect(a.progress).toBeLessThanOrEqual(1);
      const end = timerEvents(t).find((e) => e.kind === "finish");
      if (a.finishAt) expect(end?.at).toBe(a.finishAt);
      if (end && end.at > now) {
        expect(viewTimer(t, end.at - 1).state).not.toBe("finished");
        expect(viewTimer(t, end.at).state).toBe("finished");
      }
      for (const e of timerEvents(t)) if (e.kind === "step" && t.kind === "queue" && t.handsFree && t.steps[e.step].seconds > 0) expect(viewTimer(t, e.at).step).toBe(e.step);
    }
  });
  it("nags about a finished one until you say stop", () => {
    const t = start(down({ seconds: 60 }), NOW);
    const s = S({ "alerts.timersNag": true });
    expect(take(itemAlerts(t, s, NOW), 4).map((a) => [a.kind, (a.at - NOW) / MIN])).toEqual([["timer", 1], ["timerNag", 2], ["timerNag", 3], ["timerNag", 4]]);
    expect(take(itemAlerts(acknowledge(t, NOW + MIN), s, NOW), 4)).toHaveLength(1);
  });
});
