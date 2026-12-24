import { afterEach, describe, expect, it } from "vitest";
import { contrast, hexToOklch, oklch } from "./color";
import { ownColor, theme, underground } from "./theme";
import { phoneSound } from "./melodies";
import { CATEGORY_COLORS } from "./model";
import { DEFAULTS, REGISTRY, searchSettings, step } from "./settings";
import { clockParts, sayAway, sayClock, sayDate, sayDay, sayDuration, sayNag, sayRepeat, sayWhen, setDevice24h } from "./say";
import { alertText, line, mood } from "./voice";
import { crossings, metersBetween, planImport, splitMissed, tidyTitle } from "./behave";
import { parseChecklist, resetChecklist, toChecklist, toPlain, toggleItem } from "./checklist";
import { row, sections } from "./list";
import { itemAlerts, nagPlan, take } from "./engine";
import { NO_REPEAT, newReminder, stamp } from "./model";
import { NOW, S, at, doc, rem } from "./test/kit";
import { DAY, HOUR, MIN, SEC, iso } from "./time";

afterEach(() => setDevice24h(null));

describe("everything can be read, on every coat", () => {
  const coats = REGISTRY["look.coat"].options.map((o) => o.value);
  const cases = coats.flatMap((coat) => (["dark", "light"] as const).flatMap((mode) => [1, 1.15, 1.5].map((c) => [coat, mode, c] as const)));
  it.each(cases)("%s, %s, contrast %s", (coat, mode, c) => {
    for (const hue of REGISTRY["look.hue"].stops) {
      const { color } = theme(S({ "look.coat": coat, "look.mode": mode, "look.contrast": c, "look.hue": hue }), { dark: true, reduceMotion: false });
      for (const on of [color.ground, color.raised, color.key]) {
        expect(contrast(color.text, on), "text").toBeGreaterThanOrEqual(7);
        expect(contrast(color.quiet, on), "quiet").toBeGreaterThanOrEqual(4.5);
        expect(contrast(color.accent, on), "accent").toBeGreaterThanOrEqual(4.5);
        expect(contrast(color.late, on), "late").toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(color.onAccent, color.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color.onLate, color.late)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color.text, color.lateWash)).toBeGreaterThanOrEqual(7);
      expect(contrast(color.late, color.lateWash)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color.text, color.accentWash)).toBeGreaterThanOrEqual(7);
    }
  });
  it("category dots show up on every coat", () => {
    for (const coat of coats) for (const mode of ["dark", "light"] as const) {
      const t = theme(S({ "look.coat": coat, "look.mode": mode }), { dark: true, reduceMotion: false });
      for (const c of CATEGORY_COLORS) expect(contrast(ownColor(c, t), t.color.raised)).toBeGreaterThanOrEqual(3);
    }
  });
  it("colour maths comes back to where it started", () => {
    for (const hex of ["#f0a32f", "#141517", "#5b9cf5", "#ffffff", "#000000"]) {
      const { l, c, h } = hexToOklch(hex);
      expect(oklch(l, c, h)).toBe(hex);
    }
  });
});

describe("how things are said", () => {
  const s = S({ "time.clock": "12" });
  it.each<[number, string]>([[0.5, "30 sec"], [1, "1 min"], [59, "59 min"], [60, "1 hr"], [90, "1 hr 30 min"], [1439, "23 hr 59 min"], [1440, "1 day"], [1500, "1 day 1 hr"], [2879, "2 days"], [10080, "7 days"], [20160, "2 weeks"]])("%s min is %s", (m, text) => expect(sayDuration(m)).toBe(text));
  it("times", () => {
    expect(clockParts(0, s)).toEqual({ digits: "12:00", suffix: "AM" });
    expect(clockParts(12 * 60 + 5, s)).toEqual({ digits: "12:05", suffix: "PM" });
    expect(clockParts(0, S({ "time.clock": "24", "time.zero": true }))).toEqual({ digits: "00:00", suffix: "" });
    setDevice24h(true);
    expect(clockParts(19 * 60, S())).toEqual({ digits: "19:00", suffix: "" });
  });
  it("days", () => {
    expect([at(13, 9), at(14, 9), at(15, 9), at(17, 9), at(21, 9)].map((t) => sayDay(t, NOW, s))).toEqual(["Yesterday", "Today", "Tomorrow", "Thursday", "Mon Dec 21"]);
    expect(sayDate(at(3, 9, 0, 0, 2027), NOW, s)).toBe("Sun Jan 3, 2027");
    expect(sayWhen(at(15, 1), at(14, 23), S({ "time.clock": "24", "time.rollover": 3 }))).toBe("Today 1:00");
  });
  it("how long until", () => {
    expect([30 * SEC, MIN + 1, 2 * HOUR, 26 * HOUR].map((d) => sayAway(NOW + d, NOW))).toEqual(["in under a minute", "in 2 min", "in 2 hr", "in 1 day"]);
    expect([10 * SEC, 3 * MIN, 5 * HOUR + 20 * MIN, 3 * DAY].map((d) => sayAway(NOW - d, NOW))).toEqual(["just now", "3 min late", "5 hr 20 min late", "3 days late"]);
  });
  it("a countdown reads 0:00 only when it's over", () => {
    expect([1, 999, 1000, 0, 61_000].map((x) => sayClock(x))).toEqual(["0:01", "0:01", "0:01", "0:00", "1:01"]);
    expect(sayClock(90_061_000, { up: true })).toBe("1d 1:01:01");
    expect(sayClock(12_340, { tenths: true })).toBe("0:12.3");
  });
  it("nags and repeats", () => {
    expect(sayNag(nagPlan({ mode: "on", everyMin: 5, times: 1, escalate: "none", until: null }, s))).toBe("Every 5 min, 1 time");
    expect(sayNag(nagPlan({ mode: "on", everyMin: 1, times: null, escalate: "both", until: null }, s))).toBe("Every 1 min until it’s done, closer and louder");
    expect(sayRepeat({ ...NO_REPEAT, unit: "month", monthBy: "weekday" }, iso(at(8, 9)), s, NOW)).toBe("Every month on the 2nd Tuesday");
    expect(sayRepeat({ ...NO_REPEAT, unit: "week", days: [6, 0] }, null, s, NOW)).toBe("Weekends");
  });
});

describe("attitude", () => {
  it("never gets nicer as you ignore it", () => {
    let last = 0;
    for (let i = 0; i < 40; i++) {
      expect(mood(i)).toBeGreaterThanOrEqual(last);
      last = mood(i);
    }
    expect(line(0, S())).not.toBe(line(9, S()));
  });
  it("your own lines hold at the last one, and blanks are skipped", () => {
    const s = S({ "voice.pack": "mine", "voice.mine": ["a", " ", "b"] });
    expect([0, 1, 2, 50].map((n) => line(n, s))).toEqual(["a", "b", "b", "b"]);
    expect(line(0, S({ "voice.pack": "mine" }))).toBe(line(0, S()));
  });
  it("hides everything personal when asked", () => {
    const r = rem(at(14, 9), { title: "Secret", notes: "very secret" });
    const s = S({ "alerts.private": true });
    for (const a of take(itemAlerts(r, s, NOW), 5)) expect(JSON.stringify(alertText(a, doc([r]), s))).not.toMatch(/secret/i);
  });
  it("a checklist says what's next", () => {
    const r = rem(at(14, 9), { notes: "- [x] keys\n- [ ] wallet" });
    expect(alertText(take(itemAlerts(r, S(), NOW), 1)[0], doc([r]), S()).body).toBe("1 of 2. Next: wallet");
  });
});

describe("places", () => {
  const home = { ...stamp(NOW), id: "h", name: "Home", address: "", lat: 45.5, lng: -122.6, radius: 100, unplaced: false };
  const here = (m: number, accuracy = 10) => ({ lat: 45.5 + m / 111_195, lng: -122.6, accuracy });
  const s = S();
  it("measures", () => expect(metersBetween(home, here(500))).toBeCloseTo(500, 0));
  it("being there already isn't arriving", () => {
    expect(crossings({}, [home], here(0), NOW, s).events).toEqual([]);
  });
  it("arrives, wobbles at the edge without leaving, then leaves", () => {
    let w = crossings({}, [home], here(900), NOW, s).where;
    const step = (m: number, min: number) => {
      const x = crossings(w, [home], here(m), NOW + min * MIN, s);
      w = x.where;
      return x.events.map((e) => e.trigger);
    };
    expect([step(50, 10), step(108, 20), step(95, 21), step(400, 30)]).toEqual([["arrive"], [], [], ["leave"]]);
  });
  it("notices late rather than never when the wait gets in the way", () => {
    let w = crossings({}, [home], here(900), NOW, s).where;
    w = crossings(w, [home], here(0), NOW + 10 * MIN, s).where;
    const soon = crossings(w, [home], here(900), NOW + 11 * MIN, s);
    expect(soon.events).toEqual([]);
    expect(crossings(soon.where, [home], here(900), NOW + 16 * MIN, s).events).toEqual([{ placeId: "h", trigger: "leave" }]);
  });
  it("told each crossing only once, as iOS does: a quick errand counts, a wobble rings once, and it never gets it backwards", () => {
    let w = crossings({}, [home], here(0), NOW, s, true).where;
    const go = (m: number, min: number) => {
      const x = crossings(w, [home], here(m), NOW + min * MIN, s, true);
      w = x.where;
      expect(w.h.inside).toBe(m < 100);
      return x.events.map((e) => e.trigger).join();
    };
    // Out for four minutes, and out again after six.
    expect([go(900, 10), go(0, 14), go(900, 16)]).toEqual(["leave", "arrive", "leave"]);
    // Parked right on the edge.
    expect([go(0, 60), go(900, 61), go(0, 62), go(900, 63), go(0, 64)]).toEqual(["arrive", "leave", "", "", ""]);
    expect([go(900, 90), go(0, 200)]).toEqual(["leave", "arrive"]);
  });
  it("never watches a place that has no pin", () => expect(crossings({}, [{ ...home, unplaced: true }], here(0), NOW, s).where).toEqual({}));
});

describe("importing", () => {
  const found = [{ id: "1", title: "a", notes: "", due: NOW, place: null }, { id: "2", title: "b", notes: "", due: null, place: "Work" }];
  const s = S({ "import.places": true, "import.delete": true });
  it("twice brings nothing new, even after you delete it", () => {
    const one = planImport(found, doc([]), s, NOW);
    expect([one.reminders.length, one.taken]).toEqual([2, ["1", "2"]]);
    const d = doc(one.reminders.map((r) => ({ ...r, deletedAt: iso(NOW) })), { places: one.places });
    expect(planImport(found, d, s, NOW).reminders).toHaveLength(0);
  });
  it("won't guess where a place is", () => expect(planImport(found, doc([]), s, NOW).places[0]).toMatchObject({ name: "Work", unplaced: true }));
});

describe("odds and ends", () => {
  it("what you missed is listed, nags aren't repeated back at you", () => {
    const r = rem(at(14, 9));
    const a = take(itemAlerts(r, S(), NOW), 7);
    const { ring, missed } = splitMissed(a, at(14, 9, 31), S());
    expect([ring.length, missed.map((x) => x.kind)]).toEqual([1, ["main"]]);
  });
  it("checklists: old and new spellings, there and back", () => {
    const notes = "[ ] milk\n[x] eggs\n- [ ] bread";
    expect(parseChecklist(notes).map((i) => i.done)).toEqual([false, true, false]);
    expect(resetChecklist(notes)).toBe("[ ] milk\n- [ ] eggs\n- [ ] bread");
    expect(toggleItem(notes, 0)).toBe("- [x] milk\n[x] eggs\n- [ ] bread");
    expect(toggleItem(notes, 9)).toBe(notes);
    expect(toPlain(toChecklist("a\n\nb"))).toBe("a\nb");
  });
  it("capitals, except where they'd be wrong", () => {
    expect(["buy milk", "iPhone case", "éclair", "", "123 go"].map((t) => tidyTitle(t, S()))).toEqual(["Buy milk", "iPhone case", "Éclair", "", "123 go"]);
  });
  it("+ and − walk the stops, and 'until it's done' is past the end", () => {
    const d = REGISTRY["nag.times"];
    expect([step(d, 6, 1), step(d, 50, 1), step(d, 0, 1), step(d, 0, -1), step(d, 1, -1), step(d, 7, 1), step(d, 7, -1)]).toEqual([8, 0, 0, 50, 1, 8, 6]);
    expect([step(REGISTRY["look.stripe"], 1, -1), step(REGISTRY["look.stripe"], 0, -1)]).toEqual([0, 0]);
  });
  it("the old names find the new settings", () => {
    for (const q of ["dayminder", "nag-me", "actionable snooze", "melody", "autocomplete", "bold graphics", "time zone override", "rotation", "pre-alarm"]) expect(searchSettings(q, "ios").length, q).toBeGreaterThan(0);
    expect(searchSettings("silent mode", "web")).not.toContain("alerts.real");
  });
  it("they're called badgrs, and the old word still finds them", () => {
    for (const [k, d] of Object.entries(REGISTRY)) {
      const seen = `${d.label} ${d.help ?? ""} ${d.kind === "pick" ? d.options.map((o) => o.label).join(" ") : ""}`.replace("Nag-Me", "");
      expect(seen, k).not.toMatch(/\bnag/i);
    }
    for (const q of ["nag", "nags", "nagging", "badgr", "badger"]) expect(searchSettings(q, "ios"), q).toContain("nag.on");
  });
  it("one kind of apostrophe, and a search finds it typed either way", () => {
    for (const [k, d] of Object.entries(REGISTRY)) expect(`${d.label}${d.help ?? ""}${d.kind === "pick" ? d.options.map((o) => `${o.label}${o.note ?? ""}`).join("") : ""}`, k).not.toContain("'");
    expect(searchSettings("i'm in", "ios")).toContain("time.zone");
    expect(searchSettings("I’m in", "ios")).toContain("time.zone");
  });
  it("nothing on the list is lost, however it's grouped", () => {
    const d = doc([rem(at(14, 7)), rem(at(14, 9)), rem(at(15, 9)), rem(at(20, 9)), rem(at(25, 9, 0, 1, 2027)), rem(null), rem(at(14, 9), { categoryId: "deleted-one" })]);
    for (const g of ["time", "category", "priority", "none"] as const) for (const week of [true, false]) {
      expect(sections(d, S({ "list.group": g, "list.week": week }), NOW).flatMap((x) => x.items)).toHaveLength(7);
    }
  });
});

describe("the burrow", () => {
  it("stays readable all the way down, in every coat", () => {
    for (const coat of ["badger", "oled", "graphite", "honey", "alarmed"] as const) {
      for (const mode of ["dark", "light"] as const) {
        const top = theme({ ...DEFAULTS, "look.coat": coat, "look.mode": mode }, { dark: true, reduceMotion: false });
        const seen = new Set<string>();
        for (const depth of [1, 2, 3, 4, 5] as const) {
          const { color: c } = underground(top, depth);
          seen.add(c.ground);
          for (const on of [c.ground, c.raised, c.key]) {
            expect(contrast(c.text, on), `${coat} ${mode} ${depth} text`).toBeGreaterThanOrEqual(7);
            for (const ink of [c.quiet, c.accent, c.late]) expect(contrast(ink, on), `${coat} ${mode} ${depth} ${ink} on ${on}`).toBeGreaterThanOrEqual(4.49);
          }
        }
        expect(seen.size).toBe(5);
      }
    }
  });
});

describe("the sound a locked phone plays", () => {
  it("comes as close to the number asked for as one file can", () => {
    const f = (n: number) => phoneSound("chime", { "sound.loops": n });
    expect([1, 2, 3, 4, 5, 10, 0].map(f)).toEqual(["chime.wav", "chime-2.caf", "chime-4.caf", "chime-4.caf", "chime-long.caf", "chime-long.caf", "chime-long.caf"]);
    expect(phoneSound("none", { "sound.loops": 1 })).toBe(false);
  });
});

describe("a finished row", () => {
  it("says when it was finished, not when it was due", () => {
    const now = Date.UTC(2026, 11, 14, 16);
    const r = newReminder(now, { title: "Bill", dueAt: "2026-12-10T20:00:00.000Z", completedAt: "2026-12-13T17:30:00.000Z" });
    const x = row(r, { categories: [] }, DEFAULTS, now);
    expect(x.spoken).toMatch(/^Bill, done /);
    expect(x.spoken).toContain(sayWhen(Date.parse("2026-12-13T17:30:00.000Z"), now, DEFAULTS));
    expect(x.late).toBe(false);
  });
});
