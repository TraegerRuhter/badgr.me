/** One test per defect in the audit (docs/plans/badgr-2.md §2). If one fails, an old bug is back. */
import { afterEach, describe, expect, it } from "vitest";
import { crossed, finish, fireTime, nudge, snoozeUntil } from "./actions";
import { alertsBetween, itemAlerts, planAlerts, take } from "./engine";
import { NO_REPEAT, NO_ROUNDS, newTimer } from "./model";
import { NOW, S, at, doc, hm, quiet, rem } from "./test/kit";
import { HOUR, MIN, iso, ms, parts, setTimeZone } from "./time";
import { addTime, reset, start, timerEvents, viewTimer } from "./timers";

afterEach(() => setTimeZone(null));
const daily = { ...NO_REPEAT, unit: "day" as const };
const monthly = { ...NO_REPEAT, unit: "month" as const };

describe("the audit", () => {
  it("A1: snoozing a daily 9:00 leaves it a daily 9:00", () => {
    let r = rem(at(14, 9), { repeat: daily });
    r = snoozeUntil(r, at(14, 9, 20));
    expect(fireTime(r)).toBe(at(14, 9, 20));
    r = finish(r, at(14, 9, 25), quiet);
    expect(ms(r.dueAt)).toBe(at(15, 9));
  });

  it("A2: a monthly on the 31st goes back to the 31st", () => {
    let r = rem(at(31, 9, 0, 0, 2027), { repeat: monthly });
    const days: number[] = [];
    for (let i = 0; i < 4; i++) {
      r = finish(r, ms(r.dueAt)! + MIN, quiet);
      days.push(parts(ms(r.dueAt)!).d);
    }
    expect(days).toEqual([28, 31, 30, 31]);
  });

  it("A3: every reminder at a place rings, not just the first", () => {
    const place = { placeId: "p", trigger: "arrive" as const, again: false, firedAt: null };
    const list = [rem(null, { place }), rem(null, { place }), rem(null, { place })].map((r) => crossed(r, NOW));
    expect(alertsBetween(doc(list), quiet, NOW - 1, NOW).map((a) => a.kind)).toEqual(["place", "place", "place"]);
  });

  it("A4: alarms at the same moment all come through", () => {
    const list = [rem(at(14, 9)), rem(at(14, 9)), rem(at(14, 9))];
    expect(alertsBetween(doc(list), quiet, at(14, 9) - 1000, at(14, 9))).toHaveLength(3);
  });

  it("A5: what rang while the app was shut can still be listed", () => {
    const missed = alertsBetween(doc([rem(at(14, 9))]), quiet, at(14, 8, 30), at(14, 13));
    expect(missed.map((a) => hm(a.at))).toEqual(["14 09:00"]);
  });

  it("A7: +1m belongs to this run; reset goes back to what was set", () => {
    let t = start(newTimer(NOW, { seconds: 300 }), NOW);
    t = addTime(t, 60_000, NOW + MIN);
    expect(viewTimer(t, NOW + MIN).leftMs).toBe(5 * MIN);
    expect(viewTimer(reset(t, NOW), NOW).leftMs).toBe(5 * MIN);
    expect(t.seconds).toBe(300);
  });

  it("A8: a queue left alone is where the clock says it is", () => {
    const steps = [1, 2, 3].map((n) => ({ id: `${n}`, title: `${n}`, seconds: 60 }));
    const t = start(newTimer(NOW, { kind: "queue", steps }), NOW);
    const v = viewTimer(t, NOW + 2.5 * MIN);
    expect([v.step, v.shownMs]).toEqual([2, 30_000]);
    expect(timerEvents(t).map((e) => e.at - NOW)).toEqual([MIN, 2 * MIN, 3 * MIN]);
  });

  it("A10: a repeat that finishes itself is planned days ahead", () => {
    const r = rem(at(14, 9), { repeat: { ...daily, auto: true } });
    expect(planAlerts(doc([r]), quiet, NOW).alerts.slice(0, 3).map((a) => hm(a.at))).toEqual(["14 09:00", "15 09:00", "16 09:00"]);
  });

  it("A20: one relentless nag can't push out tomorrow's alarm", () => {
    const loud = rem(at(14, 7), { nag: { mode: "on", everyMin: 1, times: null, escalate: "none", until: null } });
    const quietOne = rem(at(16, 9));
    const plan = planAlerts(doc([loud, quietOne]), S(), NOW);
    expect(plan.alerts.some((a) => a.itemId === quietOne.id && a.kind === "main")).toBe(true);
    expect(plan.alerts.length).toBeLessThanOrEqual(60);
    // The phone runs out of nags long before the 16th, and says so then, not afterwards.
    const nags = plan.alerts.filter((a) => a.kind === "nag" && a.itemId === loud.id);
    expect(plan.until).toBe(nags.at(-1)!.at + MIN);
    expect(plan.alerts.find((a) => a.kind === "refill")?.at).toBe(plan.until);
  });

  it("B1: a reminder that never nags still rings after a snooze", () => {
    const once = rem(at(14, 9), { nag: { mode: "off", everyMin: 5, times: 1, escalate: "none", until: null } });
    for (const s of [S(), S({ "nag.snoozeCounts": true })]) {
      const snoozed = snoozeUntil(snoozeUntil(once, at(14, 9, 10)), at(14, 9, 30));
      expect(take(itemAlerts(snoozed, s, NOW), 5).map((a) => hm(a.at))).toEqual(["14 09:30"]);
    }
  });

  it("B2: rounds can wait for you to finish the last one", () => {
    const rounds = { ...NO_ROUNDS, on: true, everyMin: 60, end: "count" as const, count: 3, mode: "after" as const };
    let r = rem(at(14, 9), { rounds });
    r = finish(r, at(14, 9, 40), quiet);
    expect(hm(ms(r.dueAt)!)).toBe("14 10:40");
    r = finish(r, at(14, 11), quiet);
    expect(hm(ms(r.dueAt)!)).toBe("14 12:00");
    expect(finish(r, at(14, 12), quiet).completedAt).not.toBeNull();
  });
});

describe("mistakes caught while building", () => {
  it("nudging one of a series earlier doesn't ring its old time as well", () => {
    let r = rem(at(10, 9), { repeat: daily });
    r = { ...r, dueAt: iso(at(14, 9)), slotAt: iso(at(14, 9)) };
    r = nudge(r, -60, NOW - HOUR, quiet);
    expect(hm(ms(r.dueAt)!)).toBe("14 08:00");
    expect(hm(ms(finish(r, at(14, 8, 5), quiet).dueAt)!)).toBe("15 09:00");
  });

  it("a snooze that outlasts the next repeat keeps alarms in order", () => {
    const r = snoozeUntil(rem(at(14, 9), { repeat: daily }), at(16, 10));
    expect(take(itemAlerts(r, quiet, NOW), 3).map((a) => hm(a.at))).toEqual(["16 10:00", "17 09:00", "18 09:00"]);
  });
});
