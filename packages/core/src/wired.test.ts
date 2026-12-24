/**
 * No dead switches.
 *
 * `PROBES` must name every setting (leaving one out is a type error). Each probe asks the code the
 * app really runs, and every choice a setting offers has to give a different answer. The second
 * half checks that the app really calls that code.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as B from "./behave";
import { crossed, finish, nudge, snoozeChoices, snoozeUntil, snoozeMinutes } from "./actions";
import { itemAlerts, planAlerts, take } from "./engine";
import { badgeCount, row, sections } from "./list";
import { NO_REPEAT, NO_ROUNDS, type Nag, type Reminder, newTimer, stamp } from "./model";
import { sayDate, sayDistance, sayRepeat, sayTime, sayWhen, setDevice24h, words } from "./say";
import { DEFAULTS, KEYS, REGISTRY, type Def, type Key, type Settings } from "./settings";
import { tidy } from "./doc";
import { tapeAhead } from "./tape";
import { theme } from "./theme";
import { alertMelody, alertText } from "./voice";
import { parseEntry } from "./parse";
import { NOW, at, doc, rem } from "./test/kit";
import { MIN, iso, setTimeZone, parts } from "./time";
import { start } from "./timers";

const relentless: Nag = { mode: "on", everyMin: 1, times: null, escalate: "none", until: null };
const daily = { ...NO_REPEAT, unit: "day" as const };
const late = rem(at(14, 7), { notes: "bring the blue folder" });
const place = { ...stamp(NOW), id: "home", name: "Home", address: "", lat: 45, lng: -122, radius: 100, unplaced: false };
const visit = crossed(rem(null, { place: { placeId: "home", trigger: "arrive", again: false, firedAt: null } }), at(14, 7, 58));
const timer = start(newTimer(NOW, { seconds: 90, title: "Tea" }), NOW);
const queue = start(newTimer(NOW, { kind: "queue", steps: [{ id: "a", title: "A", seconds: 60 }, { id: "b", title: "B", seconds: 60 }] }), NOW);
const phone = { dark: true, reduceMotion: false };
const look = (s: Settings) => theme(s, phone);
const lightPhone = (s: Settings) => theme(s, { dark: false, reduceMotion: true });
const rings = (r: Reminder, s: Settings, n = 12) => take(itemAlerts(r, s, NOW - 2 * 3_600_000), n).map((a) => [a.at, a.kind, a.hushed]);
const said = (r: Reminder, s: Settings, n = 8) => take(itemAlerts(r, s, NOW - 2 * 3_600_000), n).map((a) => alertText(a, doc([r]), s).body);
const heard = (r: Reminder, s: Settings, n = 8) => take(itemAlerts(r, s, NOW - 2 * 3_600_000), n).map((a) => alertMelody(a, doc([r]), s));
const main = (r: Reminder, s: Settings) => take(itemAlerts(r, s, 0), 1)[0];
const apple = [{ id: "1", title: "a", notes: "", due: null, place: null }, { id: "2", title: "b", notes: "", due: NOW, place: "Work" }];
const night = rem(at(14, 23, 30));
const mixed = doc([rem(at(14, 7)), rem(at(14, 20)), rem(at(18, 9)), rem(null), rem(at(14, 9), { categoryId: "cat-home", priority: 2 })]);

const PROBES: Record<Key, (s: Settings) => unknown> = {
  "look.mode": (s) => [look(s).color.dark, lightPhone(s).color.dark],
  "look.coat": (s) => look(s).color,
  "look.size": (s) => look(s).type,
  "nag.on": (s) => rings(late, s),
  "nag.every": (s) => rings(late, s),
  "nag.times": (s) => rings(late, s, 60).length,
  "voice.pack": (s) => said(rem(at(14, 7)), { ...s, "voice.mine": ["mine 1", "mine 2"] }),
  "snooze.minutes": (s) => snoozeMinutes(late, s),
  "sound.melody": (s) => heard(late, s),
  "alerts.paused": (s) => rings(late, s),
  "time.clock": (s) => {
    const both = [true, false].map((h24) => {
      setDevice24h(h24);
      return sayTime(at(14, 19, 30), s);
    });
    setDevice24h(null);
    return both;
  },
  "time.weekStart": (s) => [s["time.weekStart"], sayRepeat({ ...NO_REPEAT, unit: "week", days: [0, 1, 6] }, null, s, NOW)][1],

  "voice.tone": (s) => said(rem(at(14, 7)), s),
  "voice.notes": (s) => said(late, s),
  "quiet.on": (s) => rings(night, { ...s }),
  "quiet.from": (s) => rings(rem(at(14, 21), { repeat: { ...daily, unit: "hour" } }), { ...s, "quiet.on": true, "nag.on": false }, 30),
  "quiet.to": (s) => rings(night, { ...s, "quiet.on": true }),
  "quiet.how": (s) => rings(night, { ...s, "quiet.on": true }),
  "quiet.urgent": (s) => rings({ ...night, priority: 3 }, { ...s, "quiet.on": true }),
  "alerts.reminders": (s) => rings(late, s),
  "alerts.remindersSound": (s) => heard(late, s),
  "alerts.remindersNag": (s) => rings(late, s),
  "alerts.places": (s) => rings(visit, s),
  "alerts.placesSound": (s) => heard(visit, s),
  "alerts.placesNag": (s) => rings(visit, s),
  "alerts.timers": (s) => take(itemAlerts(timer, s, NOW), 3).length,
  "alerts.timersSound": (s) => take(itemAlerts(timer, s, NOW), 1).map((a) => alertMelody(a, doc([], { timers: [timer] }), s)),
  "alerts.timersNag": (s) => take(itemAlerts(timer, s, NOW), 5).length,
  "alerts.auto": (s) => rings(rem(at(14, 9), { repeat: { ...daily, auto: true } }), s),
  "alerts.push": (s) => B.wantsPush(s),
  "alerts.badge": (s) => badgeCount(mixed, s, NOW),
  "sound.volume": (s) => B.soundPlan(s),
  "sound.haptics": (s) => B.buzz("tap", s),
  "swipe.on": (s) => B.swipeAction("right", s),
  "swipe.right": (s) => B.swipeAction("right", s),
  "swipe.left": (s) => B.swipeAction("left", s),
  "add.checklist": (s) => B.notesMode("", s),
  "add.more": (s) => B.appRules(s).tuckOptions,
  "add.caps": (s) => B.tidyTitle("buy milk", s),
  "repeat.uncheck": (s) => finish(rem(at(14, 7), { repeat: daily, notes: "- [x] keys" }), NOW, s).notes,
  "alerts.openNotes": (s) => B.ringRules(s).openNotes,
  "look.boldTitles": (s) => look(s).boldTitles,
  "look.boldIcons": (s) => look(s).icon.stroke,
  "look.fillIcons": (s) => look(s).icon.filled,
  "look.phoneSize": (s) => look(s).followPhone,
  "keep.undo": (s) => B.appRules(s).undoMs,

  "snooze.choices": (s) => snoozeChoices(late, NOW, s).map((c) => c.at),
  "snooze.hour": (s) => snoozeChoices(late, NOW + 7 * 60_000, s).length,
  "snooze.evening": (s) => snoozeChoices(late, NOW, s).find((c) => c.name === "tonight")?.at,
  "snooze.morning": (s) => snoozeChoices(late, NOW, s).find((c) => c.name === "tomorrow")?.at,
  "add.times": (s) => B.appRules(s).quickTimes,
  "add.start": (s) => B.blankReminder(NOW + 7 * MIN, s).dueAt,
  "add.ruler": (s) => B.appRules(s).ruler,
  "snooze.pick": (s) => B.appRules(s).pickSnooze,
  "add.parse": (s) => parseEntry("trash tomorrow 7pm", NOW, s, doc([])).at,
  "list.nudges": (s) => B.appRules(s).nudges,
  "list.nudgeFrom": (s) => nudge(late, 60, NOW, s).dueAt,
  "list.nudgeSeries": (s) => nudge(rem(at(14, 9), { repeat: daily }), 60, NOW, s).anchorAt,
  "list.group": (s) => sections(mixed, s, NOW).map((x) => x.id),
  "list.tape": (s) => tapeAhead(s),
  "list.week": (s) => sections(mixed, s, NOW).map((x) => x.id),
  "list.away": (s) => row(late, mixed, s, NOW).away,
  "list.facts": (s) => row(rem(at(14, 9), { repeat: daily }), mixed, s, NOW).facts,
  "list.notes": (s) => row(late, mixed, s, NOW).notes,
  "list.undated": (s) => sections(mixed, s, NOW).map((x) => x.id),
  "keep.done": (s) => [0.5, 2, 5, 10, 20, 45, 75, 120, 250, 400].map((d) => tidy(doc([{ ...late, completedAt: iso(NOW - d * 86_400_000) }]), s, NOW).reminders[0].deletedAt !== null),
  "keep.trash": (s) => [2, 5, 10, 20, 45, 75, 120, 250].map((d) => tidy(doc([{ ...late, deletedAt: iso(NOW - d * 86_400_000) }]), s, NOW).reminders.length),
  "keep.backup": (s) => [B.backupDue(NOW - 2 * 86_400_000, NOW, s), B.backupDue(null, NOW, s)],
  "keep.backups": (s) => B.backupsToDrop(Array(40).fill(0), s).length,
  "repeat.late": (s) => finish(rem(at(11, 9), { repeat: daily }), NOW, s).dueAt,
  "repeat.ignored": (s) => rings(rem(at(14, 9), { repeat: daily }), { ...s, "nag.on": false }),
  "timers.quick": (s) => [B.appRules(s).quickTimers, B.blankTimer(NOW, s).seconds],
  "timers.plus": (s) => B.appRules(s).plusMs,
  "timers.awake": (s) => B.stayAwake(doc([], { timers: [timer] }), s, NOW),
  "timers.melody": (s) => take(itemAlerts(timer, s, NOW), 1).map((a) => alertMelody(a, doc([], { timers: [timer] }), s)),
  "timers.stepMelody": (s) => take(itemAlerts(queue, s, NOW), 1).map((a) => alertMelody(a, doc([], { timers: [queue] }), s)),
  "timers.nagEvery": (s) => take(itemAlerts(timer, { ...s, "alerts.timersNag": true }, NOW), 3).map((a) => a.at),
  "places.radius": (s) => B.planImport(apple, doc([]), { ...s, "import.places": true }, NOW).places[0].radius,
  "places.units": (s) => [sayDistance(500, s, true), sayDistance(500, s, false)],
  "time.zone": (s) => {
    setTimeZone(s["time.zone"] || null);
    const h = parts(NOW).h;
    setTimeZone(null);
    return h;
  },
  "time.rollover": (s) => [1, 2, 3, 4, 5, 6].map((h) => sayWhen(at(15, h) - 30 * MIN, at(14, 23), s)),
  "time.morning": (s) => parseEntry("dentist tomorrow", NOW, s, doc([])).at,
  "import.list": (s) => B.importRules(s).list,
  "import.undated": (s) => B.planImport(apple, doc([]), s, NOW).reminders.length,
  "import.places": (s) => B.planImport(apple, doc([]), s, NOW).reminders.length,
  "import.delete": (s) => B.planImport(apple, doc([]), s, NOW).taken,
  "import.auto": (s) => B.importRules(s).auto,

  "alerts.real": (s) => B.phoneAlert(main(late, s), s).real,
  "alerts.urgent": (s) => B.phoneAlert(main(late, s), s).level,
  "alerts.private": (s) => alertText(main(late, s), doc([late]), s),
  "alerts.stack": (s) => B.phoneAlert(main(late, s), s).thread,
  "alerts.grace": (s) => [0.5, 1.5, 4, 8, 12, 25, 45].map((m) => B.splitMissed([{ ...main(late, s), at: NOW - m * MIN }], NOW, s).ring.length),
  "nag.escalate": (s) => [rings(late, s), heard(late, s)],
  "nag.shrink": (s) => rings(late, { ...s, "nag.escalate": "tighten" }),
  "nag.floor": (s) => rings(rem(at(14, 7), { nag: { ...relentless, everyMin: 10, escalate: "tighten" } }), s, 40),
  "nag.loudAfter": (s) => heard(rem(at(14, 7), { nag: { ...relentless, escalate: "louder" } }), s, 14),
  "nag.loudMelody": (s) => heard(late, { ...s, "nag.escalate": "louder" }),
  "nag.snoozeCounts": (s) => rings(snoozeUntil(late, at(14, 8, 5)), s).length,
  "nag.budget": (s) => planAlerts(doc([rem(at(14, 7), { nag: relentless }), rem(at(15, 9))]), s, NOW).alerts.length,
  "alerts.slots": (s) => planAlerts(doc([rem(at(14, 9), { repeat: { ...daily, unit: "hour" } })]), s, NOW).alerts.length,
  "alerts.refill": (s) => planAlerts(doc([rem(at(14, 7), { nag: relentless })]), s, NOW).alerts.some((a) => a.kind === "refill"),
  "voice.ai": (s) => B.aiRequest(rem(NOW), { ...s, "voice.aiUrl": "https://x.test/v1" }),
  "voice.aiUrl": (s) => B.aiRequest(rem(NOW), { ...s, "voice.ai": true }),
  "voice.aiKey": (s) => B.aiRequest(rem(NOW), { ...s, "voice.ai": true, "voice.aiUrl": "https://x.test/v1" })?.headers,
  "look.density": (s) => look(s).row,
  "look.font": (s) => look(s).font,
  "look.motion": (s) => [look(s).motion.ms(300), look(s).motion.still, lightPhone(s).motion.still, lightPhone(s).motion.ms(300)],
  "look.rotation": (s) => B.orientation(s),
  "sound.strength": (s) => B.buzz("tap", s),
  "sound.loops": (s) => B.soundPlan(s).loops,
  "sound.fade": (s) => B.soundPlan(s).fadeMs,
  "swipe.reach": (s) => B.swipeReach(390, s),
  "places.again": (s) => [0.5, 1.5, 3, 7, 12, 20, 45, 90, 200].map((m) => B.crossings({ home: { inside: false, at: NOW - m * MIN } }, [place], { lat: 45, lng: -122, accuracy: 5 }, NOW, s).events.length),
  "places.map": (s) => [B.mapIsDark(s, true), B.mapIsDark(s, false)],
  "repeat.lateRounds": (s) => finish(rem(at(14, 5), { rounds: { ...NO_ROUNDS, on: true } }), NOW, s).dueAt,
  "sync.url": (s) => B.homeServer(s, "https://x.test/app/"),
  "sync.key": (s) => B.homeServer(s, "https://x.test/app/"),
  "sync.paused": (s) => B.syncRules(s).on,
  "sync.every": (s) => B.syncRules(s).everyMs,
  "sync.settings": (s) => B.syncRules(s).withSettings,

  "voice.mine": (s) => said(rem(at(14, 7)), { ...s, "voice.pack": "mine" }),
  "voice.words": (s) => words(s),
  "look.hue": (s) => look(s).color.accent,
  "look.chroma": (s) => look(s).color.accent,
  "look.contrast": (s) => [look(s).color.quiet, look(s).color.line],
  "look.stripe": (s) => look(s).stripe,
  "look.corners": (s) => look(s).radius,
  "look.spring": (s) => look(s).motion.bounce,
  "look.speed": (s) => look(s).motion.ms(300),
  "look.face": (s) => look(s).face,
  "list.claws": (s) => row(late, mixed, s, NOW).claws,
  "list.exact": (s) => row(rem(NOW + 90_500), mixed, s, NOW).away,
  "time.zero": (s) => sayTime(at(14, 7, 30), s),
  "time.order": (s) => sayDate(NOW, NOW, s),
  "timers.tenths": (s) => B.appRules(s).tenths,
  "timers.finish": (s) => B.appRules(s).showFinish,
  "sound.pitch": (s) => B.soundPlan(s).rate,
  "sound.tick": (s) => B.ticking(doc([], { timers: [timer] }), s, NOW),
  "sound.done": (s) => B.doneMelody(s),
  "ring.hold": (s) => B.ringRules(s).holdMs,
  "ring.dismiss": (s) => B.ringRules(s).canDismiss,
  "ring.order": (s) => {
    const list = [rem(at(14, 6), { id: "a" }), rem(at(14, 7), { id: "b", priority: 3 }), rem(at(14, 7, 30), { id: "c" })];
    const quietly = { ...s, "nag.on": false };
    return B.ringOrder(list.map((r) => main(r, quietly)), doc(list), s).map((a) => a.itemId);
  },
  "hood.tick": (s) => B.appRules(s).tickMs,
  "hood.undoDepth": (s) => B.appRules(s).undoDepth,
  "hood.queue": (s) => B.appRules(s).showQueue,
};

/** Every value worth trying that isn't the default. */
function others(def: Def): unknown[] {
  const d = def.default;
  switch (def.kind) {
    case "toggle":
      return [!d];
    case "pick":
      return def.options.map((o) => o.value).filter((v) => v !== d);
    case "number":
      return def.stops.filter((v) => v !== d);
    case "clock":
      return [((d as number) + 75) % 1440];
    case "numbers":
      return [(d as number[]).map((n) => Math.min(def.max, n + 1))];
    case "text":
      return [def.check === "url" ? "https://example.test/a" : "Something else"];
    case "lines":
      return [["One line", "Another"]];
    case "melody":
      return ["owl"];
    case "zone":
      return ["Asia/Tokyo"];
  }
}

const show = (v: unknown) => JSON.stringify(v, (_k, x) => (x === undefined ? "∅" : x === Infinity ? "∞" : x));

describe("every setting does something", () => {
  // The light/dark halves of this one depend on a phone set to dark; "system" is told apart by the light phone.
  it.each(KEYS)("%s", (key) => {
    const probe = PROBES[key];
    const seen = new Map<string, unknown>([[show(probe(DEFAULTS)), "the default"]]);
    for (const value of others(REGISTRY[key])) {
      const got = show(probe({ ...DEFAULTS, [key]: value } as Settings));
      expect(seen.get(got), `${key}=${JSON.stringify(value)} does the same as ${JSON.stringify(seen.get(got))}`).toBeUndefined();
      seen.set(got, value);
    }
  });
});

describe("the table itself", () => {
  const all = KEYS.map((k) => [k, REGISTRY[k] as Def] as const);
  it("starts from values its own controls can reach", () => {
    for (const [k, d] of all) if (d.kind === "number") expect(d.stops, k).toContain(d.default);
  });
  it("explains what zero means wherever zero is odd", () => {
    for (const [k, d] of all) if (d.kind === "number" && d.stops.includes(0) && !["look.chroma"].includes(k)) expect(d.zero, k).toBeTruthy();
  });
  it("has something at every depth, and no depth is a wall", () => {
    for (const depth of [1, 2, 3, 4, 5]) {
      const n = all.filter(([, d]) => d.depth === depth).length;
      expect(n).toBeGreaterThan(9);
      const groups = new Map<string, number>();
      for (const [, d] of all) if (d.depth === depth) groups.set(d.group, (groups.get(d.group) ?? 0) + 1);
      // 10 to 15 rows is where a screenful starts to overwhelm (Android settings guidelines).
      for (const [g, count] of groups) expect(count, `${depth}/${g}`).toBeLessThanOrEqual(12);
    }
  });
  it("never uses the same label twice in one group", () => {
    const names = all.map(([, d]) => `${d.group}/${d.label}`);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("the app uses what is tested here", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (f.isDirectory()) walk(join(dir, f.name));
      else if (/\.tsx?$/.test(f.name) && !/\.test\.tsx?$/.test(f.name)) files.push(readFileSync(join(dir, f.name), "utf8"));
    }
  };
  const app = join(process.cwd(), "src", "../../../apps/badgr/src");
  walk(app);
  const code = files.join("\n");
  const USED = [
    "theme(", "sections(", "row(", "glance(", "badgeCount(", "finished(", "atPlaces(", "snoozeChoices(", "snoozeMinutes(", "nudge(", "finish(", "parseEntry(", "parseTimer(",
    "alertText(", "alertMelody(", "alertsBetween(", "planAlerts(", "preview(", "tidy(", "words(", "sayDistance(", "setTimeZone(",
    "blankReminder(", "blankTimer(", "tidyTitle(", "notesMode(", "swipeAction(", "swipeReach(", "buzz(", "soundPlan(", "doneMelody(", "ringRules(", "ringOrder(",
    "splitMissed(", "phoneAlert(", "crossings(", "watchedPlaces(", "newPlaceRadius(", "mapIsDark(", "orientation(", "stayAwake(", "ticking(", "syncRules(", "backupDue(",
    "backupsToDrop(", "appRules(", "planImport(", "importRules(", "aiRequest(", "readAi(", "homeServer(", "wantsPush(", "underground(", "phoneSound(", "tapeAhead(", "marksIn(", "marksOf(", "quietIn(", "dayLoad(", "lateCount(",
  ];
  it.each(USED)("calls %s", (fn) => expect(code.includes(fn)).toBe(true));
  it("reads each app rule it is given", () => {
    for (const f of Object.keys(B.appRules(DEFAULTS))) expect(code, f).toMatch(new RegExp(`\\b${f}\\b`));
  });
});

