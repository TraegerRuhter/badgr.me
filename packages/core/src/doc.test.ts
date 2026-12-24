import { describe, expect, it } from "vitest";
import { applyUndo, cleanDoc, diff, edit, mergeDocs, put, remove, shareable, tidy, trash } from "./doc";
import { fromAlarmed, fromTask, fromTasks, readBackup } from "./migrate";
import type { Task } from "./legacy/task";
import { type Doc, newTimer } from "./model";
import { change, resolve } from "./settings";
import { itemAlerts, take } from "./engine";
import { sections, row } from "./list";
import { preview } from "./say";
import { viewTimer } from "./timers";
import { NOW, S, at, doc, hm, rem, rng } from "./test/kit";
import { DAY, HOUR, MIN, iso } from "./time";

describe("whatever was stored, it opens", () => {
  const junk = [null, undefined, 0, "", "nope", [], {}, { v: 2 }, { v: 2, reminders: "x", timers: 5, places: null, settings: 3 }, { reminders: [null, 1, "a", {}, { id: "" }, { id: "ok" }] }, { settings: { values: { "look.size": "big", "nag.every": 1e9, nope: 1 } } }];
  it.each(junk.map((j) => [JSON.stringify(j) ?? "undefined", j]))("%s", (_n, j) => {
    const d = cleanDoc(j, NOW);
    expect(() => sections(d, resolve(d.settings), NOW)).not.toThrow();
  });
  it("survives 3,000 documents with random holes punched in them", () => {
    const r = rng(77);
    const poison = [null, undefined, -1, 1e99, Number.NaN, "", "x", [], {}, true, "2026-99-99", "0000"];
    for (let i = 0; i < 3_000; i++) {
      const d = JSON.parse(JSON.stringify(doc([rem(at(14, 9)), rem(null)], { timers: [newTimer(NOW)], places: [] })));
      const target = [d.reminders[0], d.reminders[0].repeat, d.reminders[0].nag, d.reminders[0].rounds, d.reminders[0].headsUp, d.timers[0], d.timers[0].run, d.settings][r(8)];
      const keys = Object.keys(target);
      target[keys[r(keys.length)]] = poison[r(poison.length)];
      const c = cleanDoc(d, NOW);
      const s = resolve(c.settings);
      for (const x of c.reminders) {
        take(itemAlerts(x, s, NOW), 10);
        row(x, c, s, NOW);
        preview(x, s, NOW);
      }
      for (const t of c.timers) viewTimer(t, NOW);
      expect(cleanDoc(c, NOW)).toEqual(c);
    }
  });
  it("pulls a silly number into range and ignores a silly word", () => {
    expect(resolve({ values: { "nag.every": 99999, "look.coat": "tartan", "time.zone": "Mars" } })).toMatchObject({ "nag.every": 1440, "look.coat": "badger", "time.zone": "" });
  });
});

describe("undo", () => {
  it("puts back exactly what changed, and nothing else", () => {
    const a = doc([rem(at(14, 9), { title: "one" }), rem(at(14, 10), { title: "two" })]);
    const [one, two] = a.reminders;
    let b = remove(a, "reminders", one.id, NOW + 1);
    b = edit(b, "reminders", two.id, (r) => ({ ...r, title: "changed" }), NOW + 2);
    b = { ...b, settings: change(b.settings, "nag.every", 30, iso(NOW + 3)) };
    const undo = diff(a, b);
    const later = put(b, "reminders", rem(null, { title: "added since" }), NOW + 4);
    const c = applyUndo(later, undo, NOW + 5);
    expect(c.reminders.map((r) => [r.title, r.deletedAt])).toEqual([["one", null], ["two", null], ["added since", null]]);
    expect(resolve(c.settings)["nag.every"]).toBe(5);
  });
  it("undoing an add deletes it, so sync hears about it too", () => {
    const a = doc([]);
    const b = put(a, "reminders", rem(null), NOW);
    expect(applyUndo(b, diff(a, b), NOW + 1).reminders[0].deletedAt).not.toBeNull();
  });
});

describe("two devices", () => {
  const r = rng(5);
  const base = doc(Array.from({ length: 12 }, (_, i) => rem(at(14, 9, i), { title: `r${i}` })));
  const mess = (d: Doc): Doc => {
    let out = d;
    for (let i = 0; i < 6; i++) {
      const id = base.reminders[r(12)].id;
      const t = NOW + r(5) * 1000;
      out = r(3) === 0 ? remove(out, "reminders", id, t) : edit(out, "reminders", id, (x) => ({ ...x, title: `edit ${r(1000)}` }), t);
      if (r(3) === 0) out = { ...out, settings: change(out.settings, "nag.every", [1, 5, 10, 30][r(4)], iso(t)) };
      if (r(4) === 0) out = put(out, "reminders", rem(null), t);
    }
    return out;
  };
  const sorted = (d: Doc) => JSON.stringify({ ...d, reminders: [...d.reminders].sort((a, b) => (a.id < b.id ? -1 : 1)), settings: { v: Object.entries(d.settings.values).sort(), a: Object.entries(d.settings.at).sort() } });
  it("end up the same whoever syncs first, in any order, however often", () => {
    for (let i = 0; i < 300; i++) {
      const [a, b, c] = [mess(base), mess(base), mess(base)];
      expect(sorted(mergeDocs(a, b))).toBe(sorted(mergeDocs(b, a)));
      expect(sorted(mergeDocs(mergeDocs(a, b), c))).toBe(sorted(mergeDocs(a, mergeDocs(b, c))));
      const m = mergeDocs(a, b);
      expect(mergeDocs(m, a)).toBe(m);
      expect(mergeDocs(m, m)).toBe(m);
    }
  });
  it("a delete isn't undone by an older copy", () => {
    const gone = remove(base, "reminders", base.reminders[0].id, NOW + 1000);
    expect(mergeDocs(gone, base).reminders[0].deletedAt).not.toBeNull();
  });
  it("keeps device-only settings and passwords at home", () => {
    const d = { ...base, settings: { values: { "voice.aiKey": "secret", "look.rotation": "portrait", "nag.every": 10 }, at: { "voice.aiKey": iso(NOW), "nag.every": iso(NOW) } } };
    const out = shareable(d, true);
    expect(out.settings.values).toEqual({ "nag.every": 10 });
    expect(JSON.stringify(out)).not.toContain("secret");
    expect(shareable(d, false).settings.values).toEqual({});
  });
  it("an edit counts even when the phone's clock runs backwards", () => {
    const e = edit(base, "reminders", base.reminders[0].id, (x) => ({ ...x, title: "new" }), NOW - 5 * DAY);
    expect(mergeDocs(base, e).reminders[0].title).toBe("new");
  });
});

describe("housekeeping", () => {
  it("finishes the ones that finish themselves, and empties the trash on time", () => {
    const d = doc([rem(at(10, 9), { repeat: { ...rem(null).repeat, unit: "day", auto: true } }), { ...rem(null), deletedAt: iso(NOW - 31 * DAY) }]);
    const t = tidy(d, S(), NOW);
    expect(t.reminders).toHaveLength(1);
    expect(hm(Date.parse(t.reminders[0].dueAt!))).toBe("14 09:00");
    expect(tidy(t, S(), NOW)).toBe(t);
  });
  it("lists the trash, newest first", () => {
    const d = remove(remove(doc([rem(null, { title: "a" }), rem(null, { title: "b" })]), "reminders", "zzz", NOW), "categories", "cat-home", NOW + 5);
    expect(trash(d).map((x) => x.where)).toEqual(["categories"]);
  });
});

const ALARMED = {
  version: 1,
  reminders: [
    { id: "a", title: "Vitamins", notes: "[ ] D3\n[x] B12", status: "active", alarmAt: iso(at(15, 7, 30)), categoryId: "cat-home", nagMe: { enabled: true, intervalMinutes: 15, maxRepetitions: 6 }, actionableSnoozeMinutes: 30, snoozeIsDefault: false,
      repeat: { rule: "weekday", endMode: "after_count", endCount: 20, remainingReps: 18, autoComplete: false }, dayMinder: { enabled: false, intervalMinutes: 60, endMode: "off", autoComplete: false }, melodyId: "harp", alertMessage: true, sound: false,
      preAlarm: { enabled: true, leadValue: 2, leadUnit: "hours", melodyId: "owl", alertMessage: true, sound: true } },
    { id: "b", title: "Old", notes: "", status: "done", completedAt: iso(at(1, 9)), nagMe: { enabled: false, intervalMinutes: 5, maxRepetitions: 6, isDefault: true }, actionableSnoozeMinutes: 15, snoozeIsDefault: true, repeat: { rule: "never", endMode: "forever", autoComplete: false }, dayMinder: { enabled: false, intervalMinutes: 60, endMode: "off", autoComplete: false }, melodyId: "alarmed", alertMessage: true, sound: true, preAlarm: { enabled: false, leadValue: 15, leadUnit: "minutes", melodyId: "chime", alertMessage: true, sound: true } },
    { id: "c", title: "Water", notes: "", status: "active", alarmAt: iso(at(14, 11)), dayMinderBaseAt: iso(at(14, 9)), nagMe: { enabled: false, isDefault: true }, repeat: { rule: "daily", endMode: "forever", autoComplete: false }, dayMinder: { enabled: true, intervalMinutes: 60, endMode: "count", endCount: 5, autoComplete: false }, melodyId: "alarmed", alertMessage: true, sound: true, preAlarm: { enabled: false } },
    { id: "d", title: "Gym", notes: "", status: "active", nagMe: { isDefault: true }, repeat: { rule: "never" }, location: { locationId: "p1", trigger: "leave" }, alertMessage: true, sound: true },
  ],
  timers: [
    { id: "t1", title: "Tea", mode: "countdown", durationSeconds: 240, notes: "", isActive: true, melodyId: "beeper", run: { startedAt: NOW - MIN, elapsedBeforeMs: 0, queueIndex: 0, finished: false } },
    { id: "t2", title: "Quit", mode: "count_up", startDate: iso(NOW - 3 * DAY), notes: "", isActive: true, run: { startedAt: NOW - HOUR, elapsedBeforeMs: 0 } },
    { id: "t3", title: "HIIT", mode: "queue", notes: "", isActive: false, queueItems: [{ id: "1", title: "Go", durationSeconds: 60 }, { id: "2", title: "Rest", durationSeconds: 30 }], run: { startedAt: null, elapsedBeforeMs: 10_000, queueIndex: 1, finished: false } },
  ],
  categories: [{ id: "cat-home", name: "Home", color: "#007AFF", scope: "reminder" }],
  locations: [{ id: "p1", name: "Work", address: "1 Main", lat: 45.5, lng: -122.6, radiusMeters: 200 }],
  settings: { useSystemTextSize: false, textScale: 1.1, pauseAllAlarms: false, notif: { reminders: { alerts: true, sounds: true, nagMe: true }, location: { alerts: true, sounds: false, nagMe: true }, timers: { alerts: true, sounds: true, nagMe: true } }, appearance: "dark", darkStyle: "graphite", startWeekOn: 0, timeZoneOverride: null, rotation: "portrait", inAppVibrate: false, defaultChecklistMode: "checklist" },
  fired: {},
};

describe("moving in from Alarmed", () => {
  const d = fromAlarmed(ALARMED, NOW);
  const s = resolve(d.settings);
  const by = (id: string) => d.reminders.find((r) => r.id === id)!;
  it("brings every row", () => expect([d.reminders.length, d.timers.length, d.places.length, d.categories.length]).toEqual([4, 3, 1, 1]));
  it("keeps every option of a busy reminder", () => {
    expect(by("a")).toMatchObject({
      title: "Vitamins", categoryId: "cat-home", snoozeMin: 30, melody: "harp", sound: false, dueAt: iso(at(15, 7, 30)),
      nag: { mode: "on", everyMin: 15, times: 6 }, repeat: { unit: "week", days: [1, 2, 3, 4, 5], end: "count", endCount: 20, left: 18 }, headsUp: { on: true, amount: 2, unit: "hours", melody: "owl" },
    });
    expect(by("b").completedAt).toBe(iso(at(1, 9)));
    expect(by("c")).toMatchObject({ roundBase: iso(at(14, 9)), rounds: { on: true, count: 5, end: "count" } });
    expect(by("d").place).toEqual({ placeId: "p1", trigger: "leave", again: false, firedAt: null });
  });
  it("timers carry on from the same second", () => {
    const v = d.timers.map((t) => viewTimer(t, NOW));
    expect([v[0].state, v[0].leftMs]).toEqual(["running", 3 * MIN]);
    expect([v[1].state, v[1].shownMs]).toEqual(["running", 3 * DAY]);
    expect([v[2].state, v[2].step, v[2].shownMs]).toEqual(["paused", 1, 20_000]);
  });
  it("keeps your settings, and doesn't start nagging people who never asked", () => {
    expect(s).toMatchObject({ "look.size": 1.1, "look.coat": "graphite", "look.mode": "dark", "time.weekStart": "0", "look.rotation": "portrait", "sound.haptics": false, "alerts.placesSound": false, "add.checklist": "checklist", "nag.on": false, "time.clock": "24" });
    expect(take(itemAlerts({ ...by("c"), repeat: by("b").repeat, rounds: by("b").rounds }, s, NOW), 5)).toHaveLength(1);
  });
  it("reads a backup file from either app, and says no in plain words", () => {
    expect(readBackup(JSON.stringify(ALARMED), NOW).reminders).toHaveLength(4);
    expect(readBackup(JSON.stringify(d), NOW)).toEqual(d);
    expect(() => readBackup("{", NOW)).toThrow(/isn’t a backup/);
    expect(() => readBackup('{"reminders":[]}', NOW)).toThrow(/isn’t a badgr.me or Alarmed backup/);
  });
  it("copes with a half-empty old file", () => expect(fromAlarmed({ version: 1, reminders: [{ id: "x" }] }, NOW).reminders).toHaveLength(1));
});

describe("moving in from badgr.me", () => {
  const task: Task = {
    id: "00000000-0000-4000-8000-000000000001", title: "Trash", notes: null, createdAt: iso(NOW - DAY), updatedAt: iso(NOW - HOUR), fireAt: iso(at(14, 19)), nagIntervalSeconds: 300, nagMaxCount: 6, nagUntil: null,
    escalationMode: "shrink", completedAt: null, dismissedAt: null, repeatRule: "weekly", priority: 0, deviceOrigin: "web", deletedAt: null, snoozeCount: 0, leadTimeSeconds: 900, roundsIntervalSeconds: null, roundsMaxCount: null, roundsDurationSeconds: null,
  };
  const one = (p: Partial<Task>) => cleanDoc({ v: 2, reminders: [fromTask({ ...task, ...p })] }, NOW).reminders[0];
  it("rings the same number of times it used to", () => {
    const n = (p: Partial<Task>) => take(itemAlerts({ ...one({ repeatRule: null, leadTimeSeconds: null, ...p }) }, S(), NOW), 50).length;
    expect([n({ nagMaxCount: 6 }), n({ nagMaxCount: 1 }), n({ nagMaxCount: null })]).toEqual([6, 1, 50]);
  });
  it("keeps the lead time, the cadence and the pause", () => {
    expect(one({ dismissedAt: iso(NOW) })).toMatchObject({ pausedAt: iso(NOW), repeat: { unit: "week" }, headsUp: { on: true, amount: 15, unit: "minutes" }, nag: { escalate: "tighten" } });
    expect(one({ leadTimeSeconds: 86_400 }).headsUp).toMatchObject({ amount: 1, unit: "days" });
  });
  it("keeps deletes deleted", () => expect(one({ deletedAt: iso(NOW) }).deletedAt).toBe(iso(NOW)));
  it("translates the old settings", () => {
    const d = fromTasks([task], { gestures: { swipeEnabled: true, swapDirections: true }, nag: { snoozeMinutes: 25, maxPerTask: 8, globalBudget: 40 }, copy: { tone: "savage", pack: "drill" }, sync: { paused: true } }, NOW);
    expect(resolve(d.settings)).toMatchObject({ "swipe.right": "snooze", "swipe.left": "done", "snooze.minutes": 25, "nag.budget": 8, "alerts.slots": 40, "voice.tone": "savage", "voice.pack": "drill", "sync.paused": true });
  });
});

