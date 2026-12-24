/**
 * "Take out trash Tuesday 7pm every week, badgr every 5 min" → a reminder.
 *
 * Takes out only what it is sure of and leaves the rest in the title. What it understood is shown
 * as chips before anything is saved, so a wrong guess costs one tap.
 */
import { NO_REPEAT, NO_ROUNDS, type Doc, type Nag, type Repeat, type Rounds, isLive } from "./model";
import { nextOccurrence } from "./repeat";
import type { Settings } from "./settings";
import { addNights } from "./say";
import { HOUR, MIN, addDays, addMonths, atMinute, daysInMonth, make, nextWholeHour, parts, startOfDay } from "./time";

export interface Understood {
  /** What it took out of the text, in the person's own words. */
  text: string;
  kind: "date" | "time" | "repeat" | "rounds" | "nag" | "headsUp" | "category" | "priority" | "place";
}

export interface Parsed {
  title: string;
  at: number | null;
  repeat: Repeat | null;
  /** Several times a day: "at 8am and 8pm", "every 2 hours from 9 to 5". The first is `at`. */
  rounds: Pick<Rounds, "on" | "everyMin" | "end" | "count" | "durationMin" | "mode"> | null;
  /** When today's first round was, if that has gone by and `at` is a later one. */
  began: number | null;
  nag: Nag | null;
  headsUp: { amount: number; unit: "minutes" | "hours" | "days" | "weeks" } | null;
  categoryId: string | null;
  priority: 0 | 1 | 2 | 3;
  place: { placeId: string; trigger: "arrive" | "leave" } | null;
  understood: Understood[];
}

const DAYS = ["sun(?:day)?", "mon(?:day)?", "tue(?:s|sday)?", "wed(?:nesday)?", "thu(?:r|rs|rsday)?", "fri(?:day)?", "sat(?:urday)?"];
const DAY = `(?:${DAYS.join("|")})`;
const dayIndex = (w: string): number => DAYS.findIndex((d) => new RegExp(`^${d}s?$`, "i").test(w));
const MONTHS = ["jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?", "aug(?:ust)?", "sept?(?:ember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?"];
const MONTH = `(?:${MONTHS.join("|")})`;
const monthIndex = (w: string): number => MONTHS.findIndex((m) => new RegExp(`^${m}$`, "i").test(w));

const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, half: 0.5, other: 2, couple: 2 };
const NUM = `(\\d+(?:\\.\\d+)?|${Object.keys(NUMBERS).join("|")})`;
const num = (w: string): number => NUMBERS[w.toLowerCase()] ?? Number(w);
const UNIT = "(min(?:ute)?s?|m|h(?:ou)?rs?|h|days?|d|weeks?|wks?|months?|years?|yrs?)";

type U = "min" | "hour" | "day" | "week" | "month" | "year";
function unit(w: string): U {
  const x = w.toLowerCase();
  if (/^mo/.test(x)) return "month";
  if (/^m/.test(x)) return "min";
  if (/^h/.test(x)) return "hour";
  if (/^d/.test(x)) return "day";
  if (/^w/.test(x)) return "week";
  return "year";
}

/** A bare "at 7": the next 7 that people are usually awake for. */
function guessHalf(h: number): number {
  if (h === 0 || h > 12) return h;
  if (h === 12) return 12;
  return h <= 6 ? h + 12 : h;
}

const CLOCK = "(?:\\d{1,2}(?:[:.]\\d{2})?(?: ?(?:am|pm|a\\.m\\.?|p\\.m\\.?|a|p))?|noon|midday)";
/** Minutes of the day for a few times said in one breath, each later than the one before. "7 and 9pm" are both in the evening; "9 to 5" is a day at work. */
function inOrder(words: readonly string[]): number[] | null {
  const out: number[] = [];
  let after = 1440;
  for (const w of [...words].reverse()) {
    const m = /^(\d{1,2})(?:[:.](\d{2}))? ?([ap])?/i.exec(w);
    const h = m ? Number(m[1]) : 12;
    const mi = m ? Number(m[2] ?? 0) : 0;
    const half = m ? m[3]?.toLowerCase() : "p";
    if (h > 23 || mi > 59 || (half && (h < 1 || h > 12))) return null;
    const at = (x: number) => x * 60 + mi;
    const could = half ? [at((h % 12) + (half === "p" ? 12 : 0))] : h === 0 || h > 12 || /^0/.test(w) ? [at(h)] : out.length ? [at(h % 12), at((h % 12) + 12)] : [at(guessHalf(h))];
    const best = could.filter((x) => x < after).pop();
    if (best === undefined) return null;
    out.unshift(best);
    after = best;
  }
  return out;
}

export function parseEntry(input: string, now: number, s: Settings, doc: Pick<Doc, "categories" | "places">): Parsed {
  const out: Parsed = { title: input.trim(), at: null, repeat: null, rounds: null, began: null, nag: null, headsUp: null, categoryId: null, priority: 0, place: null, understood: [] };
  if (!s["add.parse"] || !out.title) return out;

  let rest = ` ${input.replace(/\s+/g, " ").trim()} `;
  let day: number | null = null; // some time on the right day
  let minute: number | null = null;
  let exact: number | null = null; // "in 20 minutes": no further rounding or guessing
  let halfGiven = false;

  /** Finds a phrase standing on its own, removes it, and remembers it. */
  const grab = (pattern: string, kind: Understood["kind"], use: (m: RegExpExecArray) => boolean | void): boolean => {
    const m = new RegExp(`(?<=[\\s,(])(?:${pattern})(?=[\\s,.;:!?)])`, "i").exec(rest);
    if (!m || use(m) === false) return false;
    out.understood.push({ text: m[0].trim(), kind });
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`.replace(/\s+/g, " ");
    return true;
  };

  /* --- labels, which can't be mistaken for anything else --- */
  const mark = /(?<=\s)(!{1,3})(?=\s)/.exec(rest);
  if (mark) {
    out.priority = mark[1].length as 1 | 2 | 3;
    out.understood.push({ text: mark[1], kind: "priority" });
    rest = rest.replace(mark[0], " ").replace(/\s+/g, " ");
  }
  const tag = /(?<=\s)#([\p{L}\p{N}_-]+)/u.exec(rest);
  if (tag) {
    const name = tag[1].toLowerCase();
    const cats = doc.categories.filter((c) => isLive(c) && c.scope === "reminder");
    const flat = (n: string) => n.toLowerCase().replace(/\s+/g, "");
    const hit = cats.find((c) => flat(c.name) === name) ?? cats.find((c) => flat(c.name).startsWith(name));
    if (hit) {
      out.categoryId = hit.id;
      out.understood.push({ text: tag[0], kind: "category" });
      rest = rest.replace(tag[0], " ").replace(/\s+/g, " ");
    }
  }

  /* --- places, by the names you gave them, longest first so "Work gym" beats "Work" --- */
  for (const p of doc.places.filter((x) => isLive(x) && x.name.trim()).sort((a, b) => b.name.length - a.name.length)) {
    const name = p.name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s");
    if (
      grab(`(?:when|once|as soon as)(?: i(?:'m| am)?)? ?(get to|get|arrive at|arrive|reach|at|leave|leaving|exit)(?: the| my)? ${name}`, "place", (m) => {
        out.place = { placeId: p.id, trigger: /^(leav|exit)/i.test(m[1]) ? "leave" : "arrive" };
      })
    ) break;
  }

  /* --- badgrs: his word, how a phone spells it when you say it, and the old one --- */
  const nagOn = (everyMin: number): Nag => ({ mode: "on", everyMin, times: null, escalate: "none", until: null });
  grab("(?:no|don'?t|without) (?:nag(?:s|ging)?|badge?r(?:s|ing)?)(?: me)?", "nag", () => {
    out.nag = { ...nagOn(s["nag.every"]), mode: "off" };
  }) ||
    grab(`(?:and |with )?(?:nags?|bug|badge?rs?|pester)(?: me)?(?: every(?: ${NUM})?| ${NUM}) ?(min(?:ute)?s?|m|h(?:ou)?rs?|h)(?: ${NUM} times| (\\d+)x)?`, "nag", (m) => {
      const n = num(m[1] ?? m[2] ?? "1");
      out.nag = { ...nagOn(Math.max(1, n * (unit(m[3]) === "hour" ? 60 : 1))), times: m[4] ? num(m[4]) : m[5] ? Number(m[5]) : null };
    }) ||
    grab("(?:and )?(?:nag|badge?r|pester) me|with (?:nags|badge?rs)", "nag", () => {
      out.nag = nagOn(s["nag.every"]);
    });

  /* --- heads-up --- */
  grab(`(?:and )?(?:with )?(?:a )?(?:heads[- ]?up |warn me |remind me )?${NUM} ?${UNIT} (?:before(?:hand)?|early|ahead)`, "headsUp", (m) => {
    const u = unit(m[2]);
    if (u === "month" || u === "year") return false;
    out.headsUp = { amount: num(m[1]), unit: ({ min: "minutes", hour: "hours", day: "days", week: "weeks" } as const)[u] };
  });

  /* --- several times a day --- */
  const several = (times: number[] | null, r: Partial<Rounds>): boolean => {
    if (!times) return false;
    const { on, everyMin, end, count, durationMin, mode } = { ...NO_ROUNDS, on: true, mode: "clock" as const, ...r };
    out.rounds = { on, everyMin, end, count, durationMin, mode };
    minute = times[0];
    halfGiven = true;
    return true;
  };
  const daily = grab(`every (?:${NUM} )?(min(?:ute)?s?|h(?:ou)?rs?),? (?:from |between )(${CLOCK}) ?(?:-|–|to|until|till|and) ?(${CLOCK})`, "rounds", (m) => {
    const every = Math.round((m[1] ? num(m[1]) : 1) * (unit(m[2]) === "hour" ? 60 : 1));
    const t = inOrder([m[3], m[4]]);
    return t !== null && every >= 1 && every <= t[1] - t[0] && several(t, { everyMin: every, end: "duration", durationMin: t[1] - t[0] });
  });
  if (!daily) {
    grab(`(?:at |@ ?)?${CLOCK}(?:(?:,? and |,? & |, ?)(?:at )?${CLOCK}){1,7}`, "rounds", (m) => {
      const words = m[0].match(new RegExp(`${CLOCK}(?=\\s|,|$)`, "gi")) ?? [];
      // "Milk 2 and 3" are numbers. Said with "at", a colon or an "am" they're times.
      if (!/^(?:at |@)|:|\d ?[ap]\.?m|noon|midday/i.test(m[0])) return false;
      const t = inOrder(words);
      const gap = t && t.length > 1 ? t[1] - t[0] : 0;
      // Rounds are evenly spaced. Three times that aren't is more than one reminder holds.
      return t !== null && gap >= 1 && t.every((x, i) => i === 0 || x - t[i - 1] === gap) && several(t, { everyMin: gap, end: "count", count: t.length });
    });
  }

  /* --- repeats --- */
  const rep = (p: Partial<Repeat>): Repeat => ({ ...NO_REPEAT, days: [], ...p });
  let repeatDays: number[] = [];
  const then = "(?:,? and |,? & |, ?|/| )";
  const list = `${DAY}s?(?:${then}${DAY}s?)*`;
  grab(`every (weekday|weekend)s?|(weekdays|weekends)`, "repeat", (m) => {
    repeatDays = /weekday/i.test(m[0]) ? [1, 2, 3, 4, 5] : [6, 0];
    out.repeat = rep({ unit: "week", days: repeatDays });
  }) ||
    // "Mon-Fri" is a habit. "Fri-Sun" may well be one weekend away, so that needs the "every".
    grab(`(every |on )?(${DAY})s? ?(?:-|–|to|thru|through) ?(${DAY})s?`, "repeat", (m) => {
      const [a, b] = [dayIndex(m[2]), dayIndex(m[3])];
      const span = Array.from({ length: ((b - a + 7) % 7) + 1 }, (_, i) => (a + i) % 7);
      if (span.length < 2 || (span.length < 5 && !/^every/i.test(m[0]))) return false;
      repeatDays = span;
      out.repeat = rep({ unit: "week", days: span });
    }) ||
    grab(`every (other |${NUM} weeks? on )?(${list})`, "repeat", (m) => {
      repeatDays = (m[3].match(new RegExp(DAY, "gi")) ?? []).map(dayIndex).filter((d) => d >= 0);
      const n = m[1] ? (/other/i.test(m[1]) ? 2 : num(m[2])) : 1;
      out.repeat = rep({ unit: "week", every: n, days: repeatDays });
    }) ||
    grab(`every month on the last day|on the last day of (?:every|each|the) month`, "repeat", () => {
      out.repeat = rep({ unit: "month", monthBy: "last" });
      const p = parts(now);
      day = make(p.y, p.mo, daysInMonth(p.y, p.mo), 12);
    }) ||
    grab(`every (?:${NUM} (?:of )?)?(hours?|days?|weeks?|months?|years?)`, "repeat", (m) => {
      out.repeat = rep({ unit: unit(m[2]) as Repeat["unit"], every: Math.max(1, Math.round(m[1] ? num(m[1]) : 1)) });
    }) ||
    grab("(hourly|daily|weekly|fortnightly|biweekly|monthly|yearly|annually)", "repeat", (m) => {
      const w = m[1].toLowerCase();
      out.repeat = rep(
        w === "hourly" ? { unit: "hour" } : w === "daily" ? { unit: "day" } : w === "weekly" ? { unit: "week" } : w === "monthly" ? { unit: "month" } : /fort|biw/.test(w) ? { unit: "week", every: 2 } : { unit: "year" },
      );
    }) ||
    grab("every (morning|afternoon|evening|night)", "repeat", (m) => {
      out.repeat = rep({ unit: "day" });
      halfGiven = true;
      minute = { morning: s["snooze.morning"], afternoon: 15 * 60, evening: s["snooze.evening"], night: 21 * 60 }[m[1].toLowerCase() as "morning"];
    }) ||
    // Several days in a row are never just the first one.
    grab(`(?:on )?${DAY}s?(?:${then}${DAY}s?){1,6}`, "repeat", (m) => {
      repeatDays = [...new Set((m[0].match(new RegExp(DAY, "gi")) ?? []).map(dayIndex).filter((d) => d >= 0))];
      if (repeatDays.length < 2) return false;
      out.repeat = rep({ unit: "week", days: repeatDays });
    });

  // "Every 2 hours from 9 to 5" isn't about one day, unless another is named below.
  if (daily && !out.repeat) out.repeat = rep({ unit: "day" });

  /* --- "in 20 minutes" --- */
  grab(`in ${NUM}(?: an?)? ?(?:of )?${UNIT}`, "time", (m) => {
    const n = num(m[1]);
    const u = unit(m[2]);
    if (u === "min") exact = now + n * MIN;
    else if (u === "hour") exact = now + n * HOUR;
    else if (n !== Math.floor(n)) return false;
    else day = u === "month" ? addMonths(now, n) : u === "year" ? addMonths(now, n * 12) : addDays(now, n * (u === "week" ? 7 : 1));
  });

  /* --- times --- */
  const setTime = (h: number, mi: number, half: string | undefined): boolean => {
    if (h > 23 || mi > 59) return false;
    if (half) {
      if (h < 1 || h > 12) return false;
      minute = ((h % 12) + (/^p/i.test(half) ? 12 : 0)) * 60 + mi;
      halfGiven = true;
    } else minute = guessHalf(h) * 60 + mi;
    return true;
  };
  if (exact === null && !out.rounds) {
    // "7p" is a time. "2 a day" is a dose.
    grab("(?:at |by |@ ?)?(\\d{1,2})(?::|\\.)?(\\d{2})?(?: ?(am|pm|a\\.m\\.?|p\\.m\\.?)|(a|p))", "time", (m) => setTime(Number(m[1]), Number(m[2] ?? 0), m[3] ?? m[4])) ||
      grab("(?:at |by |@ ?)?(\\d{1,2}):(\\d{2})", "time", (m) => {
        const h = Number(m[1]);
        // 07:30 and 19:30 are 24-hour as written; 7:30 is anyone's guess.
        if (h > 23 || Number(m[2]) > 59) return false;
        if (m[1].length === 2 && m[1][0] === "0") {
          minute = h * 60 + Number(m[2]);
          halfGiven = true;
          return true;
        }
        return setTime(h, Number(m[2]), undefined);
      }) ||
      grab("(?:at |@ ?|by )(\\d{1,2})(?: ?o'?clock)?", "time", (m) => setTime(Number(m[1]), 0, undefined)) ||
      grab("(?:at |by )?(noon|midday|midnight)", "time", (m) => {
        const midnight = /midnight/i.test(m[1]);
        minute = midnight ? 1439 : 720;
        if (midnight) minute = 0;
        halfGiven = true;
        // Midnight tonight is the start of tomorrow.
        if (midnight) day = addDays(day ?? now, 1);
      });
  }

  /* --- days --- */
  grab("(tonight|this evening)", "date", () => {
    day = now;
    if (minute === null) minute = s["snooze.evening"];
    else if (!halfGiven && minute < 720) minute += 720;
  }) ||
    grab("(?:on )?(today|tomorrow|tmrw|tmr|tom)(?: (morning|afternoon|evening|night))?", "date", (m) => {
      day = /^today/i.test(m[1]) ? now : addNights(now, 1, s);
      if (m[2]) partOfDay(m[2]);
    }) ||
    grab(`(?:on |this |next )?(${DAY})(?: (morning|afternoon|evening|night))?`, "date", (m) => {
      const word = m[1];
      // "Sat", "sun" and "wed" are words too. Those need a capital, a lead-in, or the end of the line: "sun cream".
      const last = !/[\p{L}\p{N}]/u.test(rest.slice(m.index + m[0].length));
      if (/^(?:sat|sun|wed)$/.test(word) && !last && !/^(on|this|next) /i.test(m[0])) return false;
      const want = dayIndex(word);
      let gap = (want - parts(now).dow + 7) % 7;
      if (gap === 0) gap = 7;
      // "Next Friday" on a Wednesday is the one after this week's.
      if (/^next /i.test(m[0]) && gap < 7 && gap <= (7 - ((parts(now).dow - Number(s["time.weekStart"]) + 7) % 7)) - 1) gap += 7;
      day = addDays(now, gap);
      if (m[2]) partOfDay(m[2]);
    }) ||
    grab(`(?:on )?(?:the )?(?:(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?|(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH})\\.?)(?:,? (\\d{4}))?`, "date", (m) => {
      const mo = monthIndex((m[1] ?? m[4]).replace(".", ""));
      return onDate(m[5] ? Number(m[5]) : null, mo, Number(m[2] ?? m[3]));
    }) ||
    grab("(?:on )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{2}|\\d{4}))?", "date", (m) => {
      const [a, b] = [Number(m[1]), Number(m[2])];
      // "1/2 cup" is a measure. "on 1/2", or 1/2 with nothing after it, is a day.
      if (!m[3] && !/^on /i.test(m[0]) && /^(?:1\/[2348]|2\/3|3\/[48]|5\/8|7\/8)$/.test(`${a}/${b}`) && /^\s*[\p{L}]/u.test(rest.slice(m.index + m[0].length))) return false;
      const [mo, d] = s["time.order"] === "dm" && b <= 12 ? [b, a] : [a, b];
      return onDate(m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : null, mo - 1, d);
    }) ||
    grab("(?:on )?the (\\d{1,2})(?:st|nd|rd|th)", "date", (m) => {
      const d = Number(m[1]);
      if (d < 1 || d > 31) return false;
      // "Fix the 2nd shelf" isn't about the 2nd.
      if (!/^on /i.test(m[0]) && /^\s*[\p{L}]/u.test(rest.slice(m.index + m[0].length))) return false;
      const p = parts(now);
      for (let k = 0; k < 12; k++) {
        const y = p.y + Math.floor((p.mo + k) / 12);
        const mo = (p.mo + k) % 12;
        if (d <= daysInMonth(y, mo) && make(y, mo, d, 23, 59) > now) {
          day = make(y, mo, d, 12);
          return true;
        }
      }
      return false;
    }) ||
    grab(`in (${MONTH})(?: (\\d{4}))?`, "date", (m) => {
      const mo = monthIndex(m[1]);
      // Some time this month could be any day of it. Better asked than guessed.
      return (m[2] !== undefined || mo !== parts(now).mo) && onDate(m[2] ? Number(m[2]) : null, mo, 1) && day !== null && day > now;
    }) ||
    grab("next week", "date", () => {
      day = addDays(now, 7);
    }) ||
    grab("(?:in the |this )(morning|afternoon|evening)", "date", (m) => {
      partOfDay(m[1]);
    });

  function partOfDay(word: string): void {
    const w = word.toLowerCase();
    if (minute === null) minute = { morning: s["snooze.morning"], afternoon: 15 * 60, evening: s["snooze.evening"], night: 21 * 60 }[w as "morning"];
    else if (!halfGiven && w !== "morning" && minute < 720) minute += 720;
    else if (!halfGiven && w === "morning" && minute >= 780) minute -= 720;
  }
  function onDate(year: number | null, mo: number, d: number): boolean {
    if (mo < 0 || mo > 11 || d < 1) return false;
    const y = parts(now).y;
    const pickYear = year ?? (d <= daysInMonth(y, mo) && make(y, mo, d, 23, 59) >= now ? y : y + 1);
    if (d > daysInMonth(pickYear, mo)) return false;
    day = make(pickYear, mo, d, 12);
    return true;
  }

  /* --- put it together --- */
  if (exact !== null) {
    out.at = Math.ceil(exact / MIN) * MIN;
  } else if (day !== null || minute !== null) {
    const m: number = minute ?? s["time.morning"];
    let at = atMinute(day ?? now, m);
    if (day === null && at <= now) {
      // "At 7" said at 8 AM means 7 tonight if that was open to question, else tomorrow.
      const later = !halfGiven && m < 720 ? atMinute(now, m + 720) : 0;
      at = later > now ? later : atMinute(addDays(now, 1), m);
    }
    out.at = at;
  }
  if (out.repeat && !out.place) {
    const r: Repeat = out.repeat;
    if (repeatDays.length) {
      // "Every Tue and Thu" starts on whichever comes first.
      const from = atMinute(now, minute ?? s["time.morning"]);
      out.at = repeatDays.includes(parts(from).dow) && from > now ? from : nextOccurrence(from, { ...r, every: 1 }, Math.max(now, from), Number(s["time.weekStart"]));
    } else if (out.at === null) {
      const start = r.unit === "hour" ? nextWholeHour(now) : atMinute(now, s["time.morning"]);
      out.at = start > now ? start : nextOccurrence(start, r, now);
    }
  }

  if (out.rounds && !out.place && exact === null && minute !== null) {
    // "Pills at 8am and 8pm", said at ten: tonight's still counts.
    const { everyMin, end, count, durationMin } = out.rounds;
    const first = atMinute(now, minute);
    const next = first + (Math.floor((now - first) / (everyMin * MIN)) + 1) * everyMin * MIN;
    const last = end === "count" ? first + (count - 1) * everyMin * MIN : first + durationMin * MIN;
    const today = day === null ? !repeatDays.length || repeatDays.includes(parts(now).dow) : startOfDay(day) === startOfDay(now);
    if (today && first <= now && next <= last) {
      out.at = next;
      out.began = first;
    }
  }

  const title = rest
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/^[\s,;:.-]+|[\s,;:-]+$/g, "")
    .replace(/^(?:please )?(?:remind me|don'?t let me forget|remember)(?: to| about)? /i, "")
    .replace(/ (?:at|on|by|and|in|@)$/i, "")
    .trim();
  // Shown in the order they were typed.
  out.understood.sort((a, b) => input.indexOf(a.text) - input.indexOf(b.text));
  // Nothing left but a time: the words were the title after all.
  out.title = title || input.trim();
  return out;
}

/** "pasta 9 min", "25", "1h30", "2:30 tea" → a countdown. */
export function parseTimer(input: string): { title: string; seconds: number } | null {
  const text = ` ${input.trim()} `;
  const done = (m: RegExpExecArray, seconds: number) =>
    seconds > 0 && seconds < 100 * 86_400
      ? { title: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/\b(?:timer|for)\b/gi, "").replace(/\s+/g, " ").trim(), seconds: Math.round(seconds) }
      : null;
  let m = /\s(?:(\d+):)?(\d{1,2}):(\d{2})\s/.exec(text);
  if (m) return done(m, Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]));
  m = /\s(?=\d)(?:(\d+(?:\.\d+)?) ?h(?:(?:ou)?rs?)?)? ?(?:(\d+(?:\.\d+)?) ?m(?:in(?:ute)?s?)?)? ?(?:(\d+) ?s(?:ec(?:ond)?s?)?)?(?<!\s)\s/i.exec(text);
  if (m && (m[1] || m[2] || m[3])) return done(m, Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0));
  m = /\s(\d+) ?h(?:rs?)? ?(\d{1,2})\s/i.exec(text);
  if (m) return done(m, Number(m[1]) * 3600 + Number(m[2]) * 60);
  m = /\s(\d+(?:\.\d+)?)\s/.exec(text);
  if (m) return done(m, Number(m[1]) * 60);
  return null;
}
