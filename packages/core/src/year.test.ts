/**
 * A year or two at a time, against a second opinion. The checks here work out the answer the slow,
 * obvious way, with none of the engine's own arithmetic, so the two can only agree by both being right.
 */
import { afterEach, describe, expect, it } from "vitest";
import { finish, fireTime, snoozeUntil } from "./actions";
import { applyUndo, diff, mergeDocs, put, rebase, remove, replaceDoc, tidy } from "./doc";
import { crossings } from "./behave";
import { addItems } from "./checklist";
import { type Alert, itemAlerts, nagsSoFar, planAlerts, quietEnd, stillStands, take } from "./engine";
import { type Doc, type Reminder, NO_REPEAT, NO_ROUNDS, emptyDoc, newReminder, newTimer } from "./model";
import type { Settings } from "./settings";
import { NOW, S, doc, quiet, rem, rng } from "./test/kit";
import { readDistance, sayDistance } from "./say";
import { DAY, HOUR, MIN, atMinute, fileDay, iso, make, ms, setTimeZone } from "./time";
import { addTime, elapsedMs, pause, start, timerEvents, viewTimer } from "./timers";
import { alertText, brief } from "./voice";

afterEach(() => setTimeZone(null));

/** The wall clock somewhere, straight from the browser's own tables. */
const wall = (zone: string) => {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (t: number) => {
    const [date, time] = f.format(t).split(", ");
    return { date, time };
  };
};
const until = (x: Reminder, s: Settings, from: number, to: number): Alert[] => {
  const out: Alert[] = [];
  for (const a of itemAlerts(x, s, from)) {
    if (a.at > to) break;
    out.push(a);
  }
  return out;
};
const dim = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const day = (y: number, m: number, d: number) => Date.UTC(y, m, d) / DAY;
const say = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/** Every date a series falls on, by looking at each day of the calendar and asking whether it counts. */
function dates(r: Reminder["repeat"], y0: number, m0: number, d0: number, days: number, weekStart: number): string[] {
  const first = day(y0, m0, d0);
  const dow0 = new Date(first * DAY).getUTCDay();
  const week0 = first - ((dow0 - weekStart + 7) % 7);
  const out = [say(first)];
  for (let n = first + 1; n <= first + days; n++) {
    const t = new Date(n * DAY);
    const [y, m, d, dow] = [t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCDay()];
    const months = (y - y0) * 12 + m - m0;
    const yes = {
      none: () => false,
      hour: () => false,
      day: () => (n - first) % r.every === 0,
      week: () => Math.floor((n - week0) / 7) % r.every === 0 && (r.days.length ? r.days.includes(dow) : dow === dow0),
      month: () => {
        if (months % r.every !== 0) return false;
        if (r.monthBy === "last") return d === dim(y, m);
        if (r.monthBy === "date") return d === Math.min(d0, dim(y, m));
        const nth = Math.ceil(d0 / 7);
        const all = Array.from({ length: dim(y, m) }, (_, i) => i + 1).filter((x) => new Date(Date.UTC(y, m, x)).getUTCDay() === dow0);
        return d === (all[nth - 1] ?? all[all.length - 1]);
      },
      year: () => months % (12 * r.every) === 0 && d === Math.min(d0, dim(y, m)),
    }[r.unit]();
    if (yes) out.push(say(n));
  }
  return out;
}

describe("two years of repeats, in nine places, against a paper calendar", () => {
  const zones = ["America/Los_Angeles", "America/New_York", "Europe/London", "Australia/Lord_Howe", "America/Santiago", "Asia/Kathmandu", "Africa/Cairo", "Pacific/Auckland", "UTC"];
  it.each(zones)("%s", (zone) => {
    setTimeZone(zone);
    const see = wall(zone);
    const r = rng(zone.length * 7919);
    for (let i = 0; i < 260; i++) {
      const [y, m] = [2026 + r(3), r(12)];
      const d = r(4) ? 1 + r(28) : dim(y, m) - r(3);
      const [h, mi] = [r(24), [0, 15, 30, 59][r(4)]];
      const unit = (["day", "week", "month", "year"] as const)[r(4)];
      const repeat = { ...NO_REPEAT, unit, every: 1 + r(unit === "day" ? 9 : 3), days: r(2) ? [0, 1, 2, 3, 4, 5, 6].filter(() => r(2)) : [], monthBy: (["date", "weekday", "last"] as const)[r(3)] };
      if (repeat.monthBy === "last" && unit === "month" && d !== dim(y, m)) repeat.monthBy = "date";
      const weekStart = [0, 1, 6][r(3)];
      const t0 = make(y, m, d, h, mi);
      const x = rem(t0, { repeat });
      const got = until(x, { ...quiet, "time.weekStart": String(weekStart) as "0" }, t0, t0 + 730 * DAY).map((a) => see(a.at));
      const want = dates(repeat, y, m, d, 731, weekStart);
      const about = `${zone} ${see(t0).date} ${h}:${mi} ${JSON.stringify(repeat)}`;
      expect(got.map((g) => g.date), about).toEqual(want.slice(0, got.length));
      expect(want.length - got.length, about).toBeLessThanOrEqual(2);
      const set = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
      // The same time on the wall, every time, but for the odd day when that time doesn't exist.
      const off = got.filter((g) => g.time !== set);
      expect(off.length, `${about} ${JSON.stringify(off)}`).toBeLessThanOrEqual(2);
      for (const g of off) expect(g.time > set, `${about} ${JSON.stringify(g)}`).toBe(true);
    }
  });
});

describe("ignored for months", () => {
  /** What rings if nobody touches it, one step at a time from the very start. */
  function slowly(r: Reminder, s: Settings, from: number, to: number): number[] {
    const out: number[] = [];
    let cur = r;
    for (let i = 0; i < 400_000; i++) {
      const t = fireTime(cur)!;
      if (t > to) break;
      if (t >= from) out.push(t);
      let next = finish(cur, t, s, true);
      while (!next.completedAt && fireTime(next)! <= t) next = finish(next, t, s, true);
      if (next.completedAt) break;
      cur = next;
    }
    return out;
  }
  it("still rings on time, a year and a half later", () => {
    const r = rng(4242);
    for (let i = 0; i < 160; i++) {
      const unit = (["hour", "day", "week", "month", "year"] as const)[r(5)];
      const x = rem(NOW + r(5_000) * MIN, {
        repeat: { ...NO_REPEAT, unit, every: 1 + r(3), days: r(2) ? [r(7), r(7)] : [], monthBy: (["date", "weekday", "last"] as const)[r(3)], ...(r(4) ? {} : { end: "date", endDate: iso(NOW + r(500) * DAY) }) },
        rounds: r(2) || unit === "hour" ? { ...NO_ROUNDS } : { ...NO_ROUNDS, on: true, everyMin: [15, 45, 90][r(3)], end: (["day", "count", "duration"] as const)[r(3)], count: 1 + r(12), durationMin: 60 + r(600) },
      });
      const from = NOW + (30 + r(500)) * DAY;
      const to = from + 12 * DAY;
      const got = until(x, quiet, from, to).map((a) => a.at);
      expect(got, JSON.stringify({ due: x.dueAt, repeat: x.repeat, rounds: x.rounds, from: iso(from) })).toEqual(slowly(x, quiet, from, to));
    }
  });
  it("and doesn't take long about it", () => {
    const x = rem(NOW, { repeat: { ...NO_REPEAT, unit: "day" }, rounds: { ...NO_ROUNDS, on: true, everyMin: 5 } });
    const t0 = Date.now();
    for (let i = 0; i < 100; i++) take(itemAlerts(x, S(), NOW + 700 * DAY + i * HOUR), 5);
    expect(Date.now() - t0).toBeLessThan(4_000);
  });
  it("an endless nag on the last of a series that's over keeps going", () => {
    const x = rem(NOW, { repeat: { ...NO_REPEAT, unit: "day", end: "date", endDate: iso(NOW + 5 * DAY) }, nag: { mode: "on", everyMin: 60, times: null, escalate: "none", until: null } });
    expect(take(itemAlerts(x, S(), NOW + 90 * DAY), 3).map((a) => [a.kind, a.at - NOW - 90 * DAY])).toEqual([["nag", 0], ["nag", HOUR], ["nag", 2 * HOUR]]);
  });
  it("rounds every minute last all day, not the first eight hours", () => {
    const x = rem(NOW, { rounds: { ...NO_ROUNDS, on: true, everyMin: 1 } });
    const all = until(x, quiet, NOW, NOW + 2 * DAY);
    expect(all.length).toBe(16 * 60);
    expect(all[all.length - 1].at).toBe(NOW + 16 * HOUR - MIN);
  });
});

function randomDoc(r: (n: number) => number, items: number): Doc {
  const reminders = Array.from({ length: items }, (_, i) => {
    const x = rem(NOW + (r(8_000) - 3_000) * MIN, {
      id: `r${i}`, title: `r${i}`, priority: r(4) as 0,
      repeat: { ...NO_REPEAT, unit: (["none", "hour", "day", "week", "month"] as const)[r(5)], every: 1 + r(2) },
      rounds: { ...NO_ROUNDS, on: r(5) === 0, everyMin: 20 + r(200) },
      nag: { mode: (["default", "on", "on", "off"] as const)[r(4)], everyMin: [1, 5, 60][r(3)], times: r(2) ? null : 1 + r(30), escalate: r(3) ? "none" : "tighten", until: null },
      headsUp: { on: r(4) === 0, amount: 1 + r(90), unit: "minutes", melody: "chime", show: true, sound: true },
    });
    return r(6) ? x : snoozeUntil(x, NOW + r(300) * MIN);
  });
  const timers = Array.from({ length: r(4) }, (_, i) => start(newTimer(NOW, { id: `t${i}`, seconds: 60 + r(9_000), loops: 1 + r(3) }), NOW - r(60) * MIN));
  return doc(reminders, { timers });
}

describe("what the phone is given", () => {
  it("has everything up to the moment it says it runs out, and always the next real alarm", () => {
    const r = rng(99);
    for (let i = 0; i < 250; i++) {
      const items = 1 + r(40);
      const d = randomDoc(r, items);
      const s = S({ "quiet.on": r(3) === 0, "nag.budget": [1, 5, 20][r(3)], "alerts.timersNag": r(2) === 0, "alerts.refill": r(4) !== 0, "alerts.slots": [32, 60, 64][r(3)] });
      const { alerts, until: end } = planAlerts(d, s, NOW);
      const about = `case ${i}`;
      expect(alerts.length, about).toBeLessThanOrEqual(s["alerts.slots"]);
      expect(new Set(alerts.map((a) => a.key)).size, about).toBe(alerts.length);
      expect(alerts.every((a, k) => !k || a.at >= alerts[k - 1].at), about).toBe(true);
      const have = new Set(alerts.map((a) => a.key));
      const every = [...d.reminders, ...d.timers];
      for (const x of every) {
        for (const a of itemAlerts(x, s, NOW + 1)) {
          if (a.at >= (end ?? NOW + 5 * DAY)) break;
          expect(have.has(a.key), `${about}: ${a.key} is due before it runs out`).toBe(true);
        }
      }
      if (every.length < s["alerts.slots"]) {
        for (const x of every) {
          const calm = { ...s, "alerts.remindersNag": false, "alerts.timersNag": false };
          const next = take((function* () { for (const a of itemAlerts(x, calm, NOW + 1)) if (a.kind !== "heads") yield a; })(), 1)[0];
          if (next) expect(have.has(next.key), `${about}: the next real alarm of ${x.id}`).toBe(true);
        }
      }
    }
  });
  it("tomorrow's alarm, however many times today's is going to nag first", () => {
    const x = rem(NOW, { repeat: { ...NO_REPEAT, unit: "day" }, nag: { mode: "on", everyMin: 1, times: null, escalate: "none", until: null } });
    const { alerts } = planAlerts(doc([x]), S(), NOW);
    expect(alerts.some((a) => a.kind === "main" && a.at === NOW + DAY)).toBe(true);
  });
});

describe("quiet hours, for a thousand random nights", () => {
  it("nothing gets through that shouldn't, and nothing says it twice", () => {
    const r = rng(31);
    for (let i = 0; i < 1_000; i++) {
      const s = S({ "quiet.on": true, "quiet.from": r(1440), "quiet.to": r(1440) });
      const x = randomDoc(r, 1).reminders[0];
      const list = take(itemAlerts(x, s, NOW), 60).filter((a) => a.kind !== "heads");
      if (x.priority !== 3) for (const a of list) expect(quietEnd(a.at, s), JSON.stringify(x)).toBeNull();
      if (x.nag.escalate === "none") for (let k = 1; k < list.length; k++) if (list[k].kind === "nag") expect(list[k].at - list[k - 1].at, JSON.stringify(x)).toBeGreaterThanOrEqual(MIN);
    }
  });
  it("counts the same number of nags as it rang", () => {
    const r = rng(8);
    for (let i = 0; i < 400; i++) {
      const s = S({ "quiet.on": i % 2 === 0, "quiet.from": r(1440), "quiet.to": r(1440) });
      const x = { ...rem(NOW, { nag: { mode: "on", everyMin: [1, 7, 45][r(3)], times: r(2) ? null : 1 + r(40), escalate: "none", until: null } }), id: "x" } as Reminder;
      const now = NOW + r(2_000) * MIN + 1_000;
      expect(nagsSoFar(x, s, now), JSON.stringify([s["quiet.from"], s["quiet.to"], x.nag, now - NOW])).toBe(until(x, s, NOW, now).filter((a) => a.kind === "nag").length);
    }
  });
});

describe("three devices, half a year, mostly apart", () => {
  const same = (d: Doc) => JSON.stringify([d.reminders.map((x) => JSON.stringify(x)).sort(), Object.entries(d.gone ?? {}).sort(), Object.entries(d.settings.values).sort()]);
  it("end up agreeing, and what was deleted stays deleted", () => {
    const r = rng(2026);
    for (let round = 0; round < 60; round++) {
      const s = S({ "keep.trash": [1, 7, 30][r(3)], "nag.on": false });
      const devices: Doc[] = [0, 1, 2].map(() => emptyDoc(NOW));
      let server = emptyDoc(NOW);
      const last = new Map<string, "live" | "deleted">();
      let now = NOW;
      const sync = (i: number) => {
        devices[i] = mergeDocs(devices[i], server);
        server = mergeDocs(server, devices[i]);
      };
      for (let k = 0; k < 150; k++) {
        now += r(3 * 1440) * MIN + 1;
        const i = r(3);
        devices[i] = tidy(devices[i], s, now);
        const list = devices[i].reminders;
        const what = r(10);
        if (what < 3) {
          const x = newReminder(now, { title: `n${k}`, dueAt: iso(now + DAY) });
          devices[i] = put(devices[i], "reminders", x, now);
          last.set(x.id, "live");
        } else if (what < 5 && list.length) {
          const x = list[r(list.length)];
          if (x.deletedAt) continue;
          devices[i] = put(devices[i], "reminders", { ...x, title: `${x.title}+` }, now);
          last.set(x.id, "live");
        } else if (what < 7 && list.length) {
          const x = list[r(list.length)];
          devices[i] = remove(devices[i], "reminders", x.id, now);
          last.set(x.id, "deleted");
        } else if (r(3)) sync(i);
      }
      now += DAY;
      for (let k = 0; k < 6; k++) sync(k % 3);
      devices.forEach((d, i) => {
        devices[i] = tidy(d, s, now);
      });
      for (let k = 0; k < 6; k++) sync(k % 3);
      expect(same(devices[1])).toBe(same(devices[0]));
      expect(same(devices[2])).toBe(same(devices[0]));
      for (const x of devices[0].reminders) if (!x.deletedAt) expect(last.get(x.id), x.title).toBe("live");
      // Once they agree, asking again changes nothing. Otherwise they'd be passing the same news round for ever.
      const calm = devices[0];
      sync(0);
      expect(devices[0]).toBe(calm);
      expect(tidy(devices[0], s, now)).toBe(calm);
    }
  });
  it("a device that slept through the emptying of the trash doesn't bring it back", () => {
    const x = rem(NOW, { title: "Old" });
    const asleep = doc([x]);
    let awake = remove(doc([x]), "reminders", x.id, NOW + DAY);
    awake = tidy(awake, quiet, NOW + 60 * DAY);
    expect(awake.reminders).toEqual([]);
    expect(mergeDocs(awake, asleep)).toBe(awake);
    expect(mergeDocs(asleep, awake).reminders).toEqual([]);
    // But if someone wrote on it since, they meant it.
    const wanted = put(asleep, "reminders", { ...x, title: "Kept" }, NOW + 61 * DAY);
    expect(mergeDocs(awake, wanted).reminders[0].title).toBe("Kept");
  });
  it("a repeat that ticks itself off doesn't overrule what you changed since on the other device", () => {
    const x = rem(NOW, { title: "Water", repeat: { ...NO_REPEAT, unit: "day", auto: true } });
    const phone = tidy(put(tidy(doc([x]), quiet, NOW + HOUR), "reminders", { ...tidy(doc([x]), quiet, NOW + HOUR).reminders[0], title: "Water the ferns" }, NOW + 2 * HOUR), quiet, NOW + 2 * HOUR);
    const laptop = tidy(doc([x]), quiet, NOW + 5 * HOUR);
    expect(mergeDocs(laptop, phone).reminders[0].title).toBe("Water the ferns");
  });
});

describe("what someone changes, on top of what happened meanwhile", () => {
  const daily = rem(NOW, { title: "Pills", repeat: { ...NO_REPEAT, unit: "day" } });
  it("a new title doesn't undo a Done", () => {
    const now = finish(daily, NOW + MIN, quiet);
    const got = rebase(daily, { ...daily, title: "Pills with food" }, now);
    expect(got).toMatchObject({ title: "Pills with food", dueAt: now.dueAt, doneCount: 1 });
  });
  it("a new time wins, whole, and wakes up something finished since", () => {
    const once = rem(NOW);
    const later = iso(NOW + 5 * HOUR);
    const got = rebase(once, { ...once, dueAt: later, anchorAt: later, slotAt: later }, finish(once, NOW + MIN, quiet));
    expect(got).toMatchObject({ dueAt: later, anchorAt: later, completedAt: null });
  });
  it("notes from the other device survive a new priority from this one", () => {
    expect(rebase(daily, { ...daily, priority: 3 }, { ...daily, notes: "two" })).toMatchObject({ priority: 3, notes: "two" });
  });
  it("undo takes back what was done, and not what someone wrote since", () => {
    const before = doc([daily]);
    const after = put(before, "reminders", finish(daily, NOW + MIN, quiet), NOW + MIN);
    const since = put(after, "reminders", { ...after.reminders[0], notes: "two" }, NOW + 2 * MIN);
    const back = applyUndo(since, diff(before, after), NOW + 3 * MIN).reminders[0];
    expect(back).toMatchObject({ dueAt: daily.dueAt, doneCount: 0, notes: "two" });
    const gone = remove(before, "reminders", daily.id, NOW + MIN);
    expect(applyUndo(gone, diff(before, gone), NOW + 2 * MIN).reminders[0].deletedAt).toBeNull();
    const putBack = put(gone, "reminders", { ...gone.reminders[0], deletedAt: null }, NOW + 2 * MIN);
    expect(applyUndo(putBack, diff(gone, putBack), NOW + 3 * MIN).reminders[0].deletedAt).not.toBeNull();
  });
  it("restoring a backup beats a clock that's running slow, and leaves this device's own settings alone", () => {
    const mine = put(doc([daily]), "reminders", { ...daily, title: "Newer" }, NOW + 9 * DAY);
    const cur: Doc = { ...mine, settings: { values: { "sync.url": "https://home/api", "nag.every": 10 }, at: { "sync.url": iso(NOW), "nag.every": iso(NOW) } } };
    const back = replaceDoc(cur, doc([daily]), NOW);
    expect(mergeDocs(cur, back).reminders[0].title).toBe("Pills");
    expect(back.settings.values).toEqual({ "sync.url": "https://home/api" });
  });
});

describe("a timer and its + button", () => {
  it("lengthens the step you're on by exactly that much, and no other", () => {
    const r = rng(5);
    for (let i = 0; i < 1_500; i++) {
      const queue = r(2) === 0;
      let t = newTimer(NOW, { kind: queue ? "queue" : "down", seconds: 30 + r(300), loops: 1 + r(4), handsFree: r(3) > 0, steps: queue ? Array.from({ length: 1 + r(5) }, (_, k) => ({ id: `${k}`, title: `${k}`, seconds: 10 + r(200) })) : [] });
      t = start(t, NOW);
      let now = NOW;
      for (let k = 0; k < 4; k++) {
        now += r(150) * 1000;
        const before = viewTimer(t, now);
        if (before.state === "finished") break;
        const add = [60_000, 30_000, -20_000][r(3)];
        const next = addTime(t, add, now);
        const after = viewTimer(next, now);
        const about = JSON.stringify({ t, now: now - NOW, add });
        const really = Math.max(-before.shownMs, add) || 0;
        if (before.shownMs + add > 0) {
          expect(after.shownMs - before.shownMs, about).toBe(really);
          expect([after.step, after.loop], about).toEqual([before.step, before.loop]);
        }
        expect(after.leftMs - before.leftMs, about).toBe(really);
        t = next;
        if (r(4) === 0) t = start(pause(t, now), (now += 5_000));
      }
    }
  });
  it("rings when the row says the step is over", () => {
    const r = rng(6);
    for (let i = 0; i < 400; i++) {
      let t = start(newTimer(NOW, { kind: "queue", loops: 1 + r(3), steps: Array.from({ length: 1 + r(4) }, (_, k) => ({ id: `${k}`, title: "", seconds: 5 + r(90) })) }), NOW);
      t = addTime(t, 45_000, NOW + r(60) * 1000);
      for (const e of timerEvents(t)) {
        const [a, b] = [viewTimer(t, e.at - 1), viewTimer(t, e.at)];
        if (e.kind === "finish") expect(b.state).toBe("finished");
        else expect([b.loop, b.step], JSON.stringify(t)).toEqual([e.loop, e.step]);
        expect(a.shownMs).toBe(1);
      }
      expect(elapsedMs(t, NOW + DAY)).toBe(elapsedMs(t, NOW + 2 * DAY));
    }
  });
  it("counts what an older version added on the end, where it was", () => {
    const t = { ...start(newTimer(NOW, { kind: "queue", steps: [{ id: "a", title: "", seconds: 60 }, { id: "b", title: "", seconds: 60 }] }), NOW) };
    const old = { ...t, run: { ...t.run, addedMs: 30_000 } };
    expect(timerEvents(old).map((e) => e.at - NOW)).toEqual([60_000, 150_000]);
    expect(ms(iso(NOW))).toBe(NOW);
  });
});

describe("a notification that's been lying around", () => {
  const daily = rem(NOW, { id: "d", repeat: { ...NO_REPEAT, unit: "day" } });
  const tap = (due: number) => ({ type: "reminder" as const, itemId: "d", due });
  it("about yesterday's doesn't get to finish today's", () => {
    const after = doc([finish(daily, NOW + MIN, quiet)]);
    expect(stillStands(tap(NOW), after, NOW + 2 * HOUR)).toBe(false);
    expect(stillStands(tap(NOW + DAY), after, NOW + DAY)).toBe(true);
  });
  it("stands while it's waiting, whichever of its rings it was", () => {
    expect(stillStands(tap(NOW + DAY), doc([daily]), NOW + DAY)).toBe(true);
    expect(stillStands(tap(NOW), doc([snoozeUntil(daily, NOW + HOUR)]), NOW + MIN)).toBe(false);
  });
  it("a heads-up stands until the thing itself", () => {
    expect(stillStands(tap(NOW), doc([daily]), NOW - 10 * MIN)).toBe(true);
    expect(stillStands(tap(NOW), doc([{ ...daily, pausedAt: iso(NOW) }]), NOW - 10 * MIN)).toBe(false);
    expect(stillStands({ type: "app", itemId: "", due: NOW }, doc([daily]), NOW)).toBe(false);
  });
});

describe("places", () => {
  const shop = { id: "p", createdAt: iso(NOW), updatedAt: iso(NOW), deletedAt: null, name: "Shop", address: "", lat: 45.5, lng: -122.6, radius: 150, unplaced: false };
  const here = { lat: 45.6, lng: -122.6, accuracy: 5 };
  it("putting the pin where you're standing isn't arriving there", () => {
    const far = crossings({}, [shop], here, NOW, S()).where;
    const moved = crossings(far, [{ ...shop, ...{ lat: here.lat } }], here, NOW + HOUR, S());
    expect(moved.events).toEqual([]);
    expect(crossings(moved.where, [{ ...shop, lat: here.lat }], { ...here, lat: 45.5 }, NOW + 2 * HOUR, S()).events).toEqual([{ placeId: "p", trigger: "leave" }]);
  });
  it("a clock that was set back doesn't make it deaf for years", () => {
    const w = { p: { inside: false, at: NOW + 900 * DAY } };
    expect(crossings(w, [shop], { ...here, lat: 45.5 }, NOW, S()).events).toEqual([{ placeId: "p", trigger: "arrive" }]);
  });
});

describe("small print", () => {
  it("the practice alarm rings at three in the morning", () => {
    const at = atMinute(NOW + DAY, 180);
    const s = S({ "quiet.on": true });
    expect(take(itemAlerts(rem(at), s, at - MIN), 1)[0].at).not.toBe(at);
    expect(take(itemAlerts(rem(at, { source: "test" }), s, at - MIN), 1)[0].at).toBe(at);
  });
  it("a page of notes becomes a notification's worth", () => {
    const x = rem(NOW, { title: "T".repeat(500), notes: "word 🦡 ".repeat(2_000) });
    const text = brief(alertText(take(itemAlerts(x, S(), NOW), 1)[0], doc([x]), S({ "voice.notes": "notes" })));
    expect(text.title.length).toBeLessThanOrEqual(180);
    expect(text.body.length).toBeLessThanOrEqual(480);
    expect(text.body.endsWith("…")).toBe(true);
    expect(encodeURIComponent(JSON.stringify(text)).replace(/%../g, "x").length).toBeLessThan(1_500);
  });
  it("distances go in the way they're shown", () => {
    const us = { "places.units": "us" as const };
    const metric = { "places.units": "metric" as const };
    for (const m of [50, 150, 300, 1_000, 5_000]) for (const s of [us, metric]) expect(sayDistance(readDistance(sayDistance(m, s), s)!, s)).toBe(sayDistance(m, s));
    expect(Math.round(readDistance("500", us)!)).toBe(152);
    expect(readDistance("500", metric)).toBe(500);
    expect(readDistance("1,000 m", us)).toBe(1_000);
    expect(readDistance("1.5km", us)).toBe(1_500);
    expect(readDistance("far", us)).toBeNull();
  });
  it("half-typed items join the list, however the notes were written", () => {
    expect(addItems("- [x] eggs", "milk\n\n bread ")).toBe("- [x] eggs\n- [ ] milk\n- [ ] bread");
    expect(addItems("eggs", "milk")).toBe("- [ ] eggs\n- [ ] milk");
    expect(addItems("", "milk")).toBe("- [ ] milk");
    expect(addItems("as it was", "  ")).toBe("as it was");
  });
  it("a file is named by the day on the wall", () => {
    setTimeZone("America/Los_Angeles");
    expect(fileDay(Date.UTC(2026, 11, 24, 5))).toBe("2026-12-23");
  });
});
