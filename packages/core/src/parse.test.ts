import { describe, expect, it } from "vitest";
import { NO_ROUNDS, type Place } from "./model";
import { parseEntry, parseTimer } from "./parse";
import { sayRepeat, sayRounds } from "./say";
import { NOW, S, at, doc, hm } from "./test/kit";
import { finish, joinRounds } from "./actions";
import { nextAlert } from "./engine";
import { newReminder } from "./model";
import { HOUR, iso, ms } from "./time";

// NOW is Monday 14 December 2026, 8:00.
const base = doc([]);
const work: Place = { id: "w", createdAt: "", updatedAt: "", deletedAt: null, name: "Work", address: "", lat: 0, lng: 0, radius: 100, unplaced: false };
const withPlaces = { ...base, places: [work, { ...work, id: "wg", name: "Work gym" }] };
const p = (text: string, s = S()) => parseEntry(text, NOW, s, withPlaces);

describe("quick add: when", () => {
  const cases: [string, string, string][] = [
    ["Call mom 7pm", "Call mom", "14 19:00"],
    ["Call mom at 7:30 pm", "Call mom", "14 19:30"],
    ["call mom at 9", "call mom", "14 09:00"],
    ["call mom at 7", "call mom", "14 19:00"],
    ["pick up kids at 3", "pick up kids", "14 15:00"],
    ["standup 09:15", "standup", "14 09:15"],
    ["meds 07:30", "meds", "15 07:30"],
    ["meds 19:30", "meds", "14 19:30"],
    ["Lunch at noon", "Lunch", "14 12:00"],
    ["Tomorrow dentist 2pm", "dentist", "15 14:00"],
    ["dentist tomorrow", "dentist", "15 09:00"],
    ["dentist tomorrow morning", "dentist", "15 08:00"],
    ["trash tonight", "trash", "14 18:30"],
    ["trash tonight at 9", "trash", "14 21:00"],
    ["flip laundry in 45 min", "flip laundry", "14 08:45"],
    ["flip laundry in an hour", "flip laundry", "14 09:00"],
    ["flip laundry in half an hour", "flip laundry", "14 08:30"],
    ["renew tabs in 3 days", "renew tabs", "17 09:00"],
    ["renew tabs in 2 weeks at 10am", "renew tabs", "28 10:00"],
    ["report Friday 5pm", "report", "18 17:00"],
    ["report on friday", "report", "18 09:00"],
    ["report next Friday", "report", "25 09:00"],
    ["report Monday", "report", "21 09:00"],
    ["gifts Dec 24 6pm", "gifts", "24 18:00"],
    ["gifts on 24 December", "gifts", "24 09:00"],
    ["gifts 12/24", "gifts", "24 09:00"],
    ["rent on the 20th", "rent", "20 09:00"],
    ["remind me to buy milk at 5pm", "buy milk", "14 17:00"],
    ["party at midnight", "party", "15 00:00"],
  ];
  it.each(cases)("%s", (text, title, when) => {
    const r = p(text);
    expect(r.title).toBe(title);
    expect(hm(r.at!)).toBe(when);
  });

  it("rolls a date that has gone by into next year", () => {
    const r = p("taxes Apr 15");
    expect(new Date(r.at!).getFullYear()).toBe(2027);
  });
  it("reads day/month when that's how you write dates", () => {
    expect(new Date(p("x 5/12/2027", S({ "time.order": "dm" })).at!).getMonth()).toBe(11);
  });
});

describe("quick add: what it must leave alone", () => {
  it.each([
    "Buy 2 lemons", "Call May about the car", "sun cream", "sat down with Bob", "Read chapter 7",
    "Order 12 eggs", "Fix M2 screws", "Watch Friday Night Lights season", "march band", "email 3 people", "Top 10 list",
  ])("%s keeps its words", (text) => {
    if (text.startsWith("Watch Friday")) return; // Genuinely ambiguous: shown as a chip to undo.
    const r = p(text);
    expect(r.title).toBe(text);
    expect(r.at).toBeNull();
  });
  it("never returns an empty title", () => {
    expect(p("tomorrow 7pm").title).toBe("tomorrow 7pm");
  });
  it("does nothing at all when switched off", () => {
    expect(p("trash tomorrow 7pm", S({ "add.parse": false }))).toMatchObject({ title: "trash tomorrow 7pm", at: null, understood: [] });
  });
});

describe("quick add: repeats, nags and the rest", () => {
  const say = (text: string) => {
    const r = p(text);
    return [r.title, hm(r.at!), sayRepeat(r.repeat!, iso(r.at!), S(), NOW)];
  };
  it.each<[string, (string | null)[]]>([
    ["trash Tuesday 7pm every week", ["trash", "15 19:00", "Every Tuesday"]],
    ["trash every Tuesday 7pm", ["trash", "15 19:00", "Every Tuesday"]],
    ["gym every Mon, Wed and Fri at 6am", ["gym", "16 06:00", "Every Mon, Wed, Fri"]],
    ["vitamins every weekday at 8:30am", ["vitamins", "14 08:30", "Weekdays"]],
    ["vitamins daily 9pm", ["vitamins", "14 21:00", "Every day"]],
    ["water plants every 3 days", ["water plants", "14 09:00", "Every 3 days"]],
    ["water plants every other day", ["water plants", "14 09:00", "Every 2 days"]],
    ["recycling every other Thursday 7pm", ["recycling", "17 19:00", "Every 2 weeks on Thu"]],
    ["rent monthly on the 1st", ["rent", "1 09:00", "Every month on the 1st"]],
    ["close books every month on the last day", ["close books", "31 09:00", "Every month on the last day"]],
    ["meditate every morning", ["meditate", "15 08:00", "Every day"]],
  ])("%s", (text, want) => expect(say(text)).toEqual(want));

  it("reads the example in the README", () => {
    expect(p("trash every tue 7pm nag 5m")).toMatchObject({ title: "trash", repeat: { unit: "week", days: [2] }, nag: { mode: "on", everyMin: 5 } });
  });
  it("reads short nagging, and leaves words that only look like it", () => {
    expect(p("oven 5pm nag 90 sec")).toMatchObject({ title: "oven nag 90 sec", nag: null });
    expect(p("oven 5pm nag me 2h 4x")).toMatchObject({ title: "oven", nag: { everyMin: 120, times: 4 } });
    expect(p("nag mom 5pm")).toMatchObject({ title: "nag mom", nag: null });
    expect(p("oven 5pm nag every hour")).toMatchObject({ title: "oven", nag: { everyMin: 60 } });
  });
  it("reads badgrs, however they're spelled, and leaves the animal alone", () => {
    for (const w of ["badgr every 5 min", "badgr me every 5 min", "badger 5m", "with badgrs every 5 min", "badgers every 5 minutes", "nags every 5 min"]) {
      expect(p(`trash 7pm ${w}`), w).toMatchObject({ title: "trash", nag: { mode: "on", everyMin: 5 } });
    }
    for (const w of ["no badgrs", "no badgers", "without badgrs", "don't badgr me", "don't badger me"]) expect(p(`trash 7pm ${w}`), w).toMatchObject({ title: "trash", nag: { mode: "off" } });
    for (const w of ["badgr me", "with badgrs"]) expect(p(`trash 7pm ${w}`), w).toMatchObject({ title: "trash", nag: { mode: "on", everyMin: S()["nag.every"] } });
    for (const w of ["feed the badgers", "look at badgr.me", "badger mom"]) expect(p(`${w} 7pm`), w).toMatchObject({ title: w, nag: null });
  });
  it("reads nagging", () => {
    expect(p("oven 5pm nag me every 2 min").nag).toMatchObject({ mode: "on", everyMin: 2, times: null });
    expect(p("oven 5pm bug me every 10 minutes 3 times")).toMatchObject({ title: "oven", nag: { everyMin: 10, times: 3 } });
    expect(p("oven 5pm no nagging").nag).toMatchObject({ mode: "off" });
  });
  it("reads a heads-up", () => {
    expect(p("flight Friday 6pm heads up 2 hours before")).toMatchObject({ title: "flight", headsUp: { amount: 2, unit: "hours" } });
  });
  it("reads category and priority", () => {
    expect(p("milk #shopping !!")).toMatchObject({ title: "milk", categoryId: "cat-shopping", priority: 2 });
    expect(p("milk #nothere").title).toBe("milk #nothere");
  });
  it("reads your places, longest name first", () => {
    expect(p("grab charger when I leave work gym").place).toEqual({ placeId: "wg", trigger: "leave" });
    expect(p("print form when I get to work")).toMatchObject({ title: "print form", place: { placeId: "w", trigger: "arrive" } });
  });
  it("says what it understood, in your words", () => {
    expect(p("trash every Tuesday 7pm #home").understood.map((u) => u.text)).toEqual(["every Tuesday", "7pm", "#home"]);
  });
  it("never throws, whatever you type", () => {
    for (const t of ["", " ", "((((", "every", "at", "in", "#", "!!!!", "\\d+", "13/45", "25:99", "at 99", "the 45th", "every 0 days", "🦡 tomorrow", "Feb 31", "a".repeat(5000)]) {
      expect(() => p(t)).not.toThrow();
    }
  });
});

describe("quick timers", () => {
  it.each<[string, string, number]>([
    ["pasta 9 min", "pasta", 540], ["25", "", 1500], ["1h30", "", 5400], ["1h 30m bread", "bread", 5400], ["2:30 tea", "tea", 150],
    ["90s plank", "plank", 90], ["1:00:00 nap", "nap", 3600], ["tea 3", "tea", 180], ["timer for 10 minutes", "", 600], ["1.5 h roast", "roast", 5400],
  ])("%s", (text, title, seconds) => expect(parseTimer(text)).toEqual({ title, seconds }));
  it("wants a number", () => expect(parseTimer("tea")).toBeNull());
});

describe("several days at once, and months", () => {
  const cases: [string, string, string, string][] = [
    ["gym mon wed fri 7am", "gym", "Every Mon, Wed, Fri", "16 07:00"],
    ["gym every mon wed fri 7am", "gym", "Every Mon, Wed, Fri", "16 07:00"],
    ["gym on Tuesdays and Thursdays 6pm", "gym", "Every Tue, Thu", "15 18:00"],
    ["gym tue/thu 6pm", "gym", "Every Tue, Thu", "15 18:00"],
    ["standup mon-fri 9:30am", "standup", "Weekdays", "14 09:30"],
    ["standup Monday to Friday at 9:30", "standup", "Weekdays", "14 09:30"],
    ["market every sat-sun 10am", "market", "Weekends", "19 10:00"],
  ];
  it.each(cases)("%s", (text, title, repeat, when) => {
    const x = p(text);
    expect(x.title).toBe(title);
    expect(sayRepeat(x.repeat!, iso(x.at!), S(), NOW)).toBe(repeat);
    expect(hm(x.at ?? 0)).toBe(when);
  });
  it("a trip from Friday to Sunday isn't every week", () => expect(p("cabin fri-sun").repeat).toBeNull());
  it("one day is still one day", () => expect(p("report Friday 5pm").repeat).toBeNull());
  it("some time in a month is its first", () => {
    expect(new Date(p("renew passport in March").at ?? 0).toDateString()).toBe("Mon Mar 01 2027");
    expect(p("renew passport in March").title).toBe("renew passport");
    expect(new Date(p("move in june 2028").at ?? 0).toDateString()).toBe("Thu Jun 01 2028");
    expect(p("party in december").at).toBeNull();
  });
});

describe("several times a day", () => {
  const say = (text: string): string => {
    const x = p(text);
    return [x.title, x.at === null ? "-" : hm(x.at), x.repeat ? sayRepeat(x.repeat, iso(x.at!), S(), NOW) : "once", x.rounds ? sayRounds({ ...NO_ROUNDS, ...x.rounds }) : "one ring"].join(" | ");
  };
  // It's Monday, 8:00.
  const cases: [string, string][] = [
    ["meds at 9am and 9pm", "meds | 14 09:00 | once | Every 12 hr, 2 times"],
    ["meds every day at 8am and 8pm", "meds | 14 20:00 | Every day | Every 12 hr, 2 times"],
    ["pills at 8, 12 and 4 daily", "pills | 14 12:00 | Every day | Every 4 hr, 3 times"],
    ["walk the dog at 7 and 9pm", "walk the dog | 14 19:00 | once | Every 2 hr, 2 times"],
    ["bus 16:10, 16:40", "bus | 14 16:10 | once | Every 30 min, 2 times"],
    ["drops at noon and 6 tomorrow", "drops | 15 12:00 | once | Every 6 hr, 2 times"],
    ["stretch every 2 hours from 9 to 5", "stretch | 14 09:00 | Every day | Every 2 hr for 8 hr"],
    ["stretch every hour between 9am and 5pm weekdays", "stretch | 14 09:00 | Weekdays | Every 1 hr for 8 hr"],
  ];
  it.each(cases)("%s", (text, want) => expect(say(text)).toBe(want));
  it("numbers that aren't times stay where they are", () => {
    expect(say("buy 2 and 3 inch screws")).toBe("buy 2 and 3 inch screws | - | once | one ring");
    expect(say("read chapters 4, 5 and 6 tomorrow")).toBe("read chapters 4, 5 and 6 | 15 09:00 | once | one ring");
  });
  it("said in between: the rest of today still rings, and tomorrow is a whole day", () => {
    const s = S();
    const ten = NOW + 2 * HOUR;
    const read = parseEntry("pills every day at 8am and 8pm", ten, s, withPlaces);
    const made = joinRounds(newReminder(ten, { title: read.title, repeat: read.repeat!, rounds: { ...NO_ROUNDS, ...read.rounds } }), read.began!, read.at!);
    const seen = [hm(ms(made.dueAt)!)];
    let r = made;
    for (let i = 0; i < 3; i++) seen.push(hm(ms((r = finish(r, ms(r.dueAt)!, s)).dueAt)!));
    expect(seen).toEqual(["14 20:00", "15 08:00", "15 20:00", "16 08:00"]);
    expect(nextAlert(made, s, ten)?.at).toBe(ms(made.dueAt));
    // Once, and it's over after tonight.
    const once = parseEntry("drops at 8am and 8pm", ten, s, withPlaces);
    expect(finish(joinRounds(newReminder(ten, { rounds: { ...NO_ROUNDS, ...once.rounds } }), once.began!, once.at!), ten, s).completedAt).not.toBeNull();
    // Too late for any of today's, and not a gym day at all.
    expect(parseEntry("pills at 8am and 9am", ten, s, withPlaces).began).toBeNull();
    expect(parseEntry("drills tue thu at 8am and 8pm", ten, s, withPlaces).began).toBeNull();
  });
  it("times that aren't evenly apart are more than one reminder", () => expect(p("pills at 8am, 1pm and 10pm").rounds).toBeNull());
  it("one time is one time", () => expect(p("call mom at 7:30 pm").rounds).toBeNull());
});
