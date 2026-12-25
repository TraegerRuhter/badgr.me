import { describe, expect, it } from "vitest";
import { catchUp, finish, fireTime, nudge, reopen, snoozeUntil, togglePause } from "./actions";
import { alertsBetween, itemAlerts, nagsSoFar, planAlerts, quietEnd, take } from "./engine";
import { NO_HEADS_UP, NO_REPEAT, NO_ROUNDS, type Nag, type Reminder, type Repeat, type Rounds, newReminder } from "./model";
import { preview } from "./say";
import type { Settings } from "./settings";
import { NOW, S, at, doc, hm, quiet, rem, rng } from "./test/kit";
import { DAY, MIN, iso, ms } from "./time";

const nag = (everyMin: number, times: number | null, escalate: Nag["escalate"] = "none"): Nag => ({ mode: "on", everyMin, times, escalate, until: null });
const list = (r: Reminder, s: Settings, n: number, from = NOW) => take(itemAlerts(r, s, from), n).map((a) => `${a.kind} ${hm(a.at)}`);
const daily = { ...NO_REPEAT, unit: "day" as const };

describe("what rings, and when", () => {
  it("rings, then nags the number of times asked", () => {
    expect(list(rem(at(14, 9), { nag: nag(5, 3) }), S(), 9)).toEqual(["main 14 09:00", "nag 14 09:05", "nag 14 09:10", "nag 14 09:15"]);
  });
  it("follows the setting when the reminder says default", () => {
    expect(list(rem(at(14, 9)), S({ "nag.every": 20, "nag.times": 2 }), 9)).toEqual(["main 14 09:00", "nag 14 09:20", "nag 14 09:40"]);
  });
  it("nags closer and closer, but never below the floor", () => {
    const a = take(itemAlerts(rem(at(14, 9), { nag: nag(10, null, "tighten") }), S(), NOW), 40).map((x) => x.at);
    const gaps = a.slice(1).map((t, i) => (t - a[i]) / 1000);
    expect(gaps[0]).toBe(450);
    expect(gaps.every((g, i) => i === 0 || g <= gaps[i - 1])).toBe(true);
    expect(gaps.at(-1)).toBe(30);
  });
  it("gives a heads-up first, and drops it once you've snoozed", () => {
    const r = rem(at(14, 12), { headsUp: { ...NO_HEADS_UP, on: true, amount: 90 } });
    expect(list(r, quiet, 9)).toEqual(["heads 14 10:30", "main 14 12:00"]);
    expect(list(snoozeUntil(r, at(14, 13)), quiet, 9)).toEqual(["main 14 13:00"]);
  });
  it("a heads-up longer than the gap between repeats still comes out in order", () => {
    const r = rem(at(15, 9), { repeat: daily, headsUp: { ...NO_HEADS_UP, on: true, amount: 26, unit: "hours" } });
    const a = take(itemAlerts(r, quiet, NOW - DAY), 8);
    expect(a.map((x) => x.at)).toEqual([...a.map((x) => x.at)].sort((x, y) => x - y));
  });
  it("rounds ring on the clock, each with its own nags, and stop at midnight", () => {
    const rounds: Rounds = { ...NO_ROUNDS, on: true, everyMin: 60, end: "count", count: 3 };
    expect(list(rem(at(14, 9), { rounds, nag: nag(25, 5) }), S(), 20)).toEqual([
      "main 14 09:00", "nag 14 09:25", "nag 14 09:50", "round 14 10:00", "nag 14 10:25", "nag 14 10:50",
      "round 14 11:00", "nag 14 11:25", "nag 14 11:50", "nag 14 12:15", "nag 14 12:40", "nag 14 13:05",
    ]);
    expect(list(rem(at(14, 22, 30), { rounds: { ...rounds, end: "day" } }), quiet, 9)).toEqual(["main 14 22:30", "round 14 23:30"]);
  });
  it("an ignored daily still rings tomorrow, unless told to wait", () => {
    const r = rem(at(14, 9), { repeat: daily });
    expect(list(r, quiet, 3)).toEqual(["main 14 09:00", "main 15 09:00", "main 16 09:00"]);
    expect(list(r, S({ "nag.on": false, "repeat.ignored": "wait" }), 3)).toEqual(["main 14 09:00"]);
  });
  it("is silent when paused, finished, deleted, undated, or away from its place", () => {
    const r = rem(at(14, 9));
    for (const x of [togglePause(r, NOW), finish(r, NOW, S()), { ...r, deletedAt: iso(NOW) }, rem(null), rem(null, { place: { placeId: "p", trigger: "arrive", again: false, firedAt: null } })]) {
      expect(list(x, S(), 3)).toEqual([]);
    }
  });
  it("stops nagging at the time given", () => {
    const r = rem(at(14, 9), { nag: { ...nag(10, null), until: iso(at(14, 9, 25)) } });
    expect(list(r, S(), 9)).toEqual(["main 14 09:00", "nag 14 09:10", "nag 14 09:20"]);
  });
});

describe("quiet hours", () => {
  const s = S({ "quiet.on": true, "nag.on": false });
  it("knows the window either side of midnight", () => {
    expect(hm(quietEnd(at(14, 23), s)!)).toBe("15 07:00");
    expect(hm(quietEnd(at(14, 3), s)!)).toBe("14 07:00");
    expect(quietEnd(at(14, 7), s)).toBeNull();
    expect(quietEnd(at(14, 21, 59), s)).toBeNull();
    expect(hm(quietEnd(at(14, 13), S({ "quiet.on": true, "quiet.from": 720, "quiet.to": 840 }))!)).toBe("14 14:00");
  });
  it("holds an alarm until the morning, once, however much it nagged", () => {
    const r = rem(at(14, 23), { nag: nag(5, null) });
    expect(list(r, S({ "quiet.on": true }), 3)).toEqual(["main 15 07:00", "nag 15 07:05", "nag 15 07:10"]);
  });
  it("still finds a held alarm when asked in the middle of the night", () => {
    expect(list(rem(at(14, 23)), s, 3, at(15, 2))).toEqual(["main 15 07:00"]);
  });
  it("hushes instead, if you'd rather see it", () => {
    const a = take(itemAlerts(rem(at(14, 23)), S({ "quiet.on": true, "nag.on": false, "quiet.how": "hush" }), NOW), 2);
    expect(a.map((x) => [hm(x.at), x.hushed])).toEqual([["14 23:00", true]]);
  });
  it("lets urgent ones through", () => {
    expect(list(rem(at(14, 23), { priority: 3 }), s, 2)).toEqual(["main 14 23:00"]);
  });
});

describe("the phone's 64 places", () => {
  it("never plans more than it is allowed, whatever the list looks like", () => {
    const r = rng(9);
    for (let i = 0; i < 60; i++) {
      const items = Array.from({ length: 1 + r(120) }, () => randomReminder(r));
      const slots = [4, 16, 60, 64][r(4)];
      const plan = planAlerts(doc(items), S({ "alerts.slots": slots }), NOW);
      expect(plan.alerts.length).toBeLessThanOrEqual(slots);
      expect(new Set(plan.alerts.map((a) => a.key)).size).toBe(plan.alerts.length);
      expect(plan.alerts.every((a) => a.at > NOW)).toBe(true);
    }
  });
  it("gives every reminder its own alarm before anyone gets a nag", () => {
    const items = Array.from({ length: 55 }, (_, i) => rem(at(15, 9, i), { nag: nag(1, null) }));
    const plan = planAlerts(doc(items), S(), NOW);
    expect(new Set(plan.alerts.filter((a) => a.kind === "main").map((a) => a.itemId)).size).toBe(55);
  });
  it("says so when it ran out of room, and doesn't when it didn't", () => {
    expect(planAlerts(doc([rem(at(14, 9))]), S(), NOW)).toMatchObject({ until: null });
    expect(planAlerts(doc([rem(at(14, 9), { nag: nag(1, null) })]), S(), NOW).alerts.at(-1)?.kind).toBe("refill");
  });
  it("keeps the soonest ones, whatever order they're in, and knows exactly what it left out", () => {
    const r = rng(99);
    for (let i = 0; i < 40; i++) {
      const d = doc(Array.from({ length: 5 + r(90) }, () => randomReminder(r)));
      const s = S({ "alerts.slots": 20 + r(45) });
      const { alerts, until } = planAlerts(d, s, NOW);
      const rest = d.reminders.flatMap((x) => {
        let nags = 0;
        return take(itemAlerts(x, s, NOW + 1), 700).filter((a) => !["nag", "heads"].includes(a.kind) || ++nags <= s["nag.budget"]);
      }).filter((a) => !alerts.some((x) => x.key === a.key));
      const first = Math.min(...rest.map((a) => a.at));
      if (until === null) expect(rest).toEqual([]);
      else {
        expect(until).toBeLessThanOrEqual(first);
        // Nothing that could wait was kept ahead of something sooner.
        const seen = new Set<string>();
        for (const a of alerts) {
          if (a.kind === "refill") continue;
          const next = !["nag", "heads"].includes(a.kind) && !seen.has(a.itemId);
          if (next) seen.add(a.itemId);
          else expect(a.at).toBeLessThanOrEqual(first);
        }
      }
    }
  });
  it("is quick with a thousand reminders", () => {
    const r = rng(3);
    const d = doc(Array.from({ length: 1_000 }, () => randomReminder(r)));
    const t = Date.now();
    planAlerts(d, S(), NOW);
    expect(Date.now() - t).toBeLessThan(1_500);
  });
});

function randomReminder(r: (n: number) => number): Reminder {
  const repeat: Repeat = {
    ...NO_REPEAT, unit: (["none", "none", "hour", "day", "week", "month"] as const)[r(6)], every: 1 + r(3), auto: r(4) === 0,
    end: (["never", "never", "count", "now", "date"] as const)[r(5)], endCount: 1 + r(5), endDate: iso(NOW + r(40) * DAY), days: r(2) ? [r(7), r(7)] : [],
  };
  const rounds: Rounds = { on: r(4) === 0, everyMin: [15, 45, 60, 180][r(4)], end: (["day", "count", "duration"] as const)[r(3)], count: 1 + r(6), durationMin: 30 * (1 + r(12)), mode: r(3) ? "clock" : "after", auto: r(3) === 0 };
  const x = newReminder(NOW, {
    title: "r", dueAt: iso(NOW + (r(20_000) - 6_000) * MIN), repeat, rounds, priority: r(4) as 0,
    nag: { mode: (["default", "off", "on"] as const)[r(3)], everyMin: [1, 5, 30, 1440][r(4)], times: r(2) ? null : 1 + r(9), escalate: (["none", "tighten", "louder", "both"] as const)[r(4)], until: null },
    headsUp: { ...NO_HEADS_UP, on: r(3) === 0, amount: 1 + r(50), unit: (["minutes", "hours", "days"] as const)[r(3)] },
  });
  return r(5) ? x : snoozeUntil(x, NOW + r(3_000) * MIN);
}

describe("laws that hold for 3,000 random reminders", () => {
  const r = rng(1234);
  const all = Array.from({ length: 3_000 }, () => randomReminder(r));
  const settings = [S(), quiet, S({ "quiet.on": true }), S({ "quiet.on": true, "quiet.how": "hush" }), S({ "repeat.ignored": "wait" }), S({ "nag.snoozeCounts": true })];

  it("alarms come in order, with no two the same", () => {
    all.forEach((x, i) => {
      const a = take(itemAlerts(x, settings[i % 6], NOW - 3 * DAY), 80);
      for (let k = 1; k < a.length; k++) expect(a[k].at, JSON.stringify(x)).toBeGreaterThanOrEqual(a[k - 1].at);
      expect(new Set(a.map((y) => y.key)).size, JSON.stringify(x)).toBe(a.length);
    });
  });
  it("asking later gives the rest of the same list: nothing appears, vanishes or moves", () => {
    all.forEach((x, i) => {
      const s = settings[i % 6];
      const a = take(itemAlerts(x, s, NOW), 40);
      if (a.length < 10) return;
      const from = a[5].at + 1;
      const rest = a.filter((y) => y.at >= from).map((y) => y.key);
      expect(take(itemAlerts(x, s, from), rest.length).map((y) => y.key), JSON.stringify(x)).toEqual(rest);
    });
  });
  it("walking the clock forward hears exactly what was planned", () => {
    all.slice(0, 400).forEach((x, i) => {
      const s = settings[i % 6];
      const end = NOW + 2 * DAY;
      const whole = alertsBetween(doc([x]), s, NOW, end, 10_000).map((a) => a.key);
      const steps: string[] = [];
      for (let t = NOW; t < end; t += 47 * MIN) steps.push(...alertsBetween(doc([x]), s, t, Math.min(end, t + 47 * MIN), 10_000).map((a) => a.key));
      expect(steps.sort(), JSON.stringify(x)).toEqual(whole.sort());
    });
  });
  it("finishing always gets somewhere: a later time, or done", () => {
    all.forEach((x, i) => {
      const s = settings[i % 6];
      let cur = x;
      let last = -Infinity;
      for (let k = 0; k < 12 && !cur.completedAt; k++) {
        const now = Math.max(NOW, fireTime(cur) ?? NOW);
        cur = finish(cur, now, s);
        if (cur.completedAt) break;
        const due = ms(cur.dueAt)!;
        expect(due, JSON.stringify(x)).toBeGreaterThan(last);
        last = due;
        expect(cur.snoozedUntil).toBeNull();
      }
    });
  });
  it("the preview is the engine's own list", () => {
    all.slice(0, 500).forEach((x) => {
      const n = take(itemAlerts(x, S(), NOW + 1), 60).length;
      const p = preview(x, S(), NOW);
      expect(p.times.length).toBe(Math.min(4, n));
      expect(p.more).toBe(n >= 60 ? "endless" : n > 4 ? n - 4 : null);
    });
  });
  it("one that finishes itself is never left behind the clock", () => {
    all.forEach((x) => {
      const c = catchUp({ ...x, repeat: { ...x.repeat, auto: true } }, NOW, S()).row;
      if (c.repeat.unit === "none" || c.completedAt) return;
      expect(fireTime(c)!, JSON.stringify(x)).toBeGreaterThan(NOW);
    });
  });
});

describe("doing things to it", () => {
  it("counts a limited repeat down and stops", () => {
    let r = rem(at(14, 9), { repeat: { ...daily, end: "count", endCount: 3 } });
    r = finish(r, at(14, 10), quiet);
    r = finish(r, at(15, 10), quiet);
    expect([r.repeat.left, r.completedAt]).toEqual([1, null]);
    expect(finish(r, at(16, 10), quiet).completedAt).not.toBeNull();
  });
  it("ends on the date given, that day included", () => {
    const r = rem(at(14, 9), { repeat: { ...daily, end: "date", endDate: iso(at(15, 0)) } });
    const next = finish(r, at(14, 10), quiet);
    expect(hm(ms(next.dueAt)!)).toBe("15 09:00");
    expect(finish(next, at(15, 10), quiet).completedAt).not.toBeNull();
  });
  it("counts from when it was done, when asked", () => {
    const r = rem(at(1, 9), { repeat: { ...daily, every: 3, from: "done" } });
    expect(hm(ms(finish(r, at(14, 20), quiet).dueAt)!)).toBe("17 09:00");
  });
  it("done early skips this one, not the next", () => {
    expect(hm(ms(finish(rem(at(15, 9), { repeat: daily }), NOW, quiet).dueAt)!)).toBe("16 09:00");
  });
  it("+1h on something late means an hour from now", () => {
    expect(hm(ms(nudge(rem(at(10, 9)), 60, NOW, S()).dueAt)!)).toBe("14 09:00");
    expect(hm(ms(nudge(rem(at(10, 9)), 60, NOW, S({ "list.nudgeFrom": "due" })).dueAt)!)).toBe("10 10:00");
    expect(hm(ms(nudge(rem(null), 60, NOW, S()).dueAt)!)).toBe("14 09:00");
  });
  it("nudging a snoozed one moves it from where it is", () => {
    expect(hm(ms(nudge(snoozeUntil(rem(at(14, 7)), at(14, 10)), 5, NOW, S()).dueAt)!)).toBe("14 10:05");
  });
  it("comes back as it was when reopened", () => {
    const r = rem(at(14, 9));
    expect(reopen(finish(r, NOW, S()))).toMatchObject({ completedAt: null, dueAt: r.dueAt });
  });
  it("claw marks are nags that really happened", () => {
    const r = rem(at(14, 7), { nag: nag(10, 4) });
    expect([at(14, 6), at(14, 7, 5), at(14, 7, 25), at(14, 12)].map((t) => nagsSoFar(r, S(), t))).toEqual([0, 0, 2, 4]);
    expect(nagsSoFar(rem(at(13, 23), { nag: nag(60, null) }), S({ "quiet.on": true }), at(14, 9, 30))).toBe(2);
  });
  it("a relentless one ignored for ten years doesn't hang", () => {
    const r = rem(at(14, 7, 0, 11, 2016), { nag: nag(1, null, "both") });
    const t = Date.now();
    expect(nagsSoFar(r, S(), NOW)).toBeGreaterThan(5_000_000);
    expect(take(itemAlerts(r, S(), NOW), 3)).toHaveLength(3);
    expect(Date.now() - t).toBeLessThan(100);
  });
});
