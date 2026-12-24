/** Decisions the app needs that aren't about time or colour. Pure, so every setting can be tested. */
import { fireTime, tomorrowMorning } from "./actions";
import { quietEnd, type Alert } from "./engine";
import type { FreshLine } from "./voice";
import { type Doc, type Place, type Reminder, isLive, isOpen, newReminder, newTimer } from "./model";
import type { Settings } from "./settings";
import { isChecklist, toChecklist } from "./checklist";
import { NO_MELODY } from "./melodies";
import { DAY, HOUR, MIN, SEC, addDays, atMinute, iso, nextWholeHour } from "./time";
import { viewTimer } from "./timers";

/* ------------------------------------------------------------ new things */

export function defaultStart(now: number, s: Settings): number | null {
  switch (s["add.start"]) {
    case "hour":
      return nextWholeHour(now);
    case "in30":
      return Math.ceil((now + 30 * MIN) / (5 * MIN)) * 5 * MIN;
    case "morning":
      return tomorrowMorning(now, s);
    case "none":
      return null;
  }
}
export function blankReminder(now: number, s: Settings): Reminder {
  const at = defaultStart(now, s);
  return newReminder(now, { dueAt: at === null ? null : iso(at) });
}
export const blankTimer = (now: number, s: Settings) => newTimer(now, { seconds: s["timers.quick"][0] ?? 300 });

export function tidyTitle(title: string, s: Settings): string {
  const t = title.trim();
  if (!s["add.caps"] || !t) return t;
  // Leave "iPhone case" and "eBay listing" alone.
  return /^[\p{Ll}]\p{Lu}/u.test(t) ? t : t[0].toLocaleUpperCase() + t.slice(1);
}
export const notesMode = (notes: string, s: Settings): "plain" | "checklist" => (notes.trim() ? (isChecklist(notes) ? "checklist" : "plain") : s["add.checklist"]);
export const startNotes = (notes: string, s: Settings): string => (notesMode(notes, s) === "checklist" ? toChecklist(notes) : notes);

/* ---------------------------------------------------------- touch and buzz */

export type SwipeAction = Settings["swipe.right"];
export const swipeAction = (dir: "left" | "right", s: Settings): SwipeAction => (s["swipe.on"] ? s[dir === "right" ? "swipe.right" : "swipe.left"] : "none");
export const swipeReach = (width: number, s: Settings): number => Math.round(width * s["swipe.reach"]);

export type Moment = "tap" | "tick" | "done" | "warn" | "ring";
export type Buzz = { style: "light" | "medium" | "heavy" | "select" | "success" | "warning"; ms: number[] };
export function buzz(moment: Moment, s: Settings): Buzz | null {
  if (!s["sound.haptics"]) return null;
  const k = { soft: 0, regular: 1, hard: 2 }[s["sound.strength"]];
  const press = (["light", "medium", "heavy"] as const)[k];
  switch (moment) {
    case "tap":
      return { style: press, ms: [[6], [10], [18]][k] };
    case "tick":
      return { style: k === 0 ? "select" : (["select", "light", "medium"] as const)[k], ms: [[3], [5], [10]][k] };
    case "done":
      return { style: "success", ms: [[8, 40, 12], [12, 40, 20], [20, 40, 40]][k] };
    case "warn":
      return { style: "warning", ms: [[15], [30], [60]][k] };
    case "ring":
      return { style: "warning", ms: [[100, 100, 100], [200, 100, 200], [400, 100, 400]][k] };
  }
}

export interface SoundPlan {
  volume: number;
  /** 0 = until it's dealt with. */
  loops: number;
  fadeMs: number;
  rate: number;
}
export const soundPlan = (s: Settings): SoundPlan => ({ volume: s["sound.volume"], loops: s["sound.loops"], fadeMs: s["sound.fade"] * SEC, rate: s["sound.pitch"] });
export const doneMelody = (s: Settings): string | null => (s["sound.done"] === "none" ? null : s["sound.done"]);

/* --------------------------------------------------------------- ringing */

export interface RingRules {
  holdMs: number;
  canDismiss: boolean;
  openNotes: boolean;
}
export const ringRules = (s: Settings): RingRules => ({ holdMs: s["ring.hold"], canDismiss: s["ring.dismiss"], openNotes: s["alerts.openNotes"] });

/** Which of several to show first. Only the latest per item: nag 4 replaces nag 3. */
export function ringOrder(alerts: readonly Alert[], doc: Pick<Doc, "reminders">, s: Settings): Alert[] {
  const latest = new Map<string, Alert>();
  for (const a of alerts) {
    const have = latest.get(a.itemId);
    if (!have || a.at >= have.at) latest.set(a.itemId, a);
  }
  const rank = (a: Alert) => doc.reminders.find((r) => r.id === a.itemId)?.priority ?? 0;
  const list = [...latest.values()];
  switch (s["ring.order"]) {
    case "oldest":
      return list.sort((a, b) => a.due - b.due || a.at - b.at);
    case "newest":
      return list.sort((a, b) => b.at - a.at || b.due - a.due);
    case "priority":
      return list.sort((a, b) => rank(b) - rank(a) || a.due - b.due);
  }
}

/** After a gap: ring what has only just gone off, list the rest. Nothing is dropped without a word. */
export function splitMissed(alerts: readonly Alert[], now: number, s: Settings): { ring: Alert[]; missed: Alert[] } {
  const line = now - s["alerts.grace"] * MIN;
  const heard = alerts.filter((a) => a.kind !== "refill");
  return { ring: heard.filter((a) => a.at >= line), missed: heard.filter((a) => a.at < line && a.kind !== "nag" && a.kind !== "timerNag") };
}

export interface PhoneAlert {
  level: "active" | "timeSensitive";
  thread: string;
  /** Hand it to the phone's own alarm system. */
  real: boolean;
}
export const phoneAlert = (a: Alert, s: Settings): PhoneAlert => ({
  level: s["alerts.urgent"] && !a.hushed && a.kind !== "refill" ? "timeSensitive" : "active",
  thread: s["alerts.stack"] === "all" ? "badgr" : a.itemId || "badgr",
  real: s["alerts.real"] && !a.hushed && (a.kind === "main" || a.kind === "timer"),
});

/* ---------------------------------------------------------------- places */

export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** What this device last knew about each place: which side of the edge, since when, and when it last crossed the way it would cross next. */
export type Where = Record<string, { inside: boolean; at: number; before?: number; spot?: string }>;

/**
 * Which places were just entered or left. The first look only learns where you are: being at home
 * already isn't arriving. The edge has some give in it, and more when the signal is poor.
 *
 * `once`: it comes from someone who says each crossing a single time, as iOS does. Then waiting to see whether
 * it's still so would be waiting for ever. It's taken as true, and only a repeat of the same crossing stays quiet.
 */
export function crossings(
  where: Where, places: readonly Place[], here: { lat: number; lng: number; accuracy: number }, now: number, s: Settings, once = false,
): { where: Where; events: { placeId: string; trigger: "arrive" | "leave" }[] } {
  const next: Where = {};
  const events: { placeId: string; trigger: "arrive" | "leave" }[] = [];
  for (const p of places) {
    if (!isLive(p) || p.unplaced) continue;
    const d = metersBetween(here, p);
    // Moving the pin isn't going anywhere. A place that has been moved is learned afresh.
    const spot = `${p.lat},${p.lng},${p.radius}`;
    const known = where[p.id];
    const was = known && (known.spot === undefined || known.spot === spot) ? known : undefined;
    const give = Math.min(p.radius * 0.5, Math.max(10, here.accuracy * 0.5));
    const inside = was ? (was.inside ? d <= p.radius + give : d <= p.radius) : d <= p.radius;
    if (!was || inside === was.inside) {
      next[p.id] = { inside, at: was?.at ?? 0, ...(was?.before === undefined ? {} : { before: was.before }), spot };
      continue;
    }
    const last = once ? (was.before ?? 0) : was.at;
    const soon = now >= last && now - last < s["places.again"] * MIN;
    if (soon && !once) {
      // Too soon to believe. Keep the old answer, so it is noticed once the wait is over.
      next[p.id] = { ...was, spot };
      continue;
    }
    next[p.id] = { inside, at: now, before: was.at, spot };
    if (!soon) events.push({ placeId: p.id, trigger: inside ? "arrive" : "leave" });
  }
  return { where: next, events };
}

/** Places worth watching: the ones something open is waiting on. iPhones allow twenty; nearest first. */
export function watchedPlaces(doc: Doc, s: Settings, here: { lat: number; lng: number } | null, limit = 20): Place[] {
  if (s["alerts.paused"] || !s["alerts.places"]) return [];
  const wanted = new Set(doc.reminders.filter((r) => isOpen(r) && !r.pausedAt && r.place).map((r) => r.place?.placeId));
  const list = doc.places.filter((p) => isLive(p) && !p.unplaced && wanted.has(p.id));
  if (here) list.sort((a, b) => metersBetween(here, a) - metersBetween(here, b));
  return list.slice(0, limit);
}
export const newPlaceRadius = (s: Settings): number => s["places.radius"];
export const mapIsDark = (s: Settings, appIsDark: boolean): boolean => (s["places.map"] === "auto" ? appIsDark : s["places.map"] === "dark");

/* ------------------------------------------------------------- the device */

export const orientation = (s: Settings): "any" | "portrait" | "landscape" => (s["look.rotation"] === "auto" ? "any" : s["look.rotation"]);

const running = (doc: Doc, now: number) => doc.timers.some((t) => isLive(t) && ["running", "waiting"].includes(viewTimer(t, now).state));
export const stayAwake = (doc: Doc, s: Settings, now: number): boolean => s["timers.awake"] && running(doc, now);
export const ticking = (doc: Doc, s: Settings, now: number): boolean => s["sound.tick"] && running(doc, now);

/** Where the home server is: the address you gave, or a folder beside the page itself. */
export function homeServer(s: Settings, pageUrl: string | null): { url: string; headers: Record<string, string> } | null {
  const own = s["sync.url"].trim().replace(/\/+$/, "");
  const url = /^https?:\/\//.test(own) ? own : own ? null : pageUrl && /^https?:/.test(pageUrl) ? `${pageUrl.replace(/[?#].*$/, "").replace(/[^/]*$/, "")}api` : null;
  return url ? { url, headers: s["sync.key"] ? { authorization: `Bearer ${s["sync.key"]}` } : {} } : null;
}
export const wantsPush = (s: Settings): boolean => s["alerts.push"] && !s["alerts.paused"];

export const syncRules = (s: Settings) => ({ on: !s["sync.paused"], everyMs: s["sync.every"] * MIN, withSettings: s["sync.settings"] });

export function backupDue(lastAt: number | null, now: number, s: Settings): boolean {
  if (s["keep.backup"] === "off") return false;
  return lastAt === null || now - lastAt >= (s["keep.backup"] === "daily" ? DAY : 7 * DAY) - HOUR;
}
export const backupsToDrop = <T>(newestFirst: readonly T[], s: Settings): T[] => newestFirst.slice(s["keep.backups"]);

/** Every setting that is keeping something on the list from being heard. The first three stop it altogether. */
export type Mute = "alerts.reminders" | "alerts.places" | "alerts.timers" | "alerts.remindersSound" | "alerts.placesSound" | "sound.melody" | "sound.volume" | "quiet.on";
export function mutes(doc: Pick<Doc, "reminders" | "timers">, s: Settings, now: number): Mute[] {
  const open = doc.reminders.filter((r) => isOpen(r) && !r.pausedAt);
  const timed = open.some((r) => !r.place && fireTime(r) !== null);
  const placed = open.some((r) => r.place);
  const out: Mute[] = [];
  if (timed && !s["alerts.reminders"]) out.push("alerts.reminders");
  if (placed && !s["alerts.places"]) out.push("alerts.places");
  if (doc.timers.some(isLive) && !s["alerts.timers"]) out.push("alerts.timers");
  if (timed && s["alerts.reminders"] && !s["alerts.remindersSound"]) out.push("alerts.remindersSound");
  if (placed && s["alerts.places"] && !s["alerts.placesSound"]) out.push("alerts.placesSound");
  if ((timed || placed) && s["sound.melody"] === NO_MELODY) out.push("sound.melody");
  if (s["sound.volume"] === 0) out.push("sound.volume");
  if (s["quiet.on"] && quietEnd(now, s) !== null) out.push("quiet.on");
  return out;
}

export const appRules = (s: Settings) => ({
  ruler: s["add.ruler"],
  pickSnooze: s["snooze.pick"],
  tickMs: s["hood.tick"],
  undoMs: s["keep.undo"] * SEC,
  undoDepth: s["hood.undoDepth"],
  showQueue: s["hood.queue"],
  tuckOptions: s["add.more"],
  plusMs: s["timers.plus"] * SEC,
  tenths: s["timers.tenths"],
  showFinish: s["timers.finish"],
  nudges: s["list.nudges"],
  quickTimes: s["add.times"],
  quickTimers: s["timers.quick"],
});

/* ------------------------------------------------- Apple Reminders import */

export interface AppleReminder {
  id: string;
  title: string;
  notes: string;
  due: number | null;
  place: string | null;
}
export interface ImportResult {
  reminders: Reminder[];
  places: Place[];
  skipped: number;
  /** Originals that may be deleted now. */
  taken: string[];
}

/** Remembers where each one came from, so importing again brings in only what's new. */
export function planImport(found: readonly AppleReminder[], doc: Doc, s: Settings, now: number): ImportResult {
  const out: ImportResult = { reminders: [], places: [], skipped: 0, taken: [] };
  const known = new Set(doc.reminders.map((r) => r.source));
  for (const a of found) {
    const source = `apple:${a.id}`;
    if (known.has(source) || (a.place && !s["import.places"]) || (!a.place && a.due === null && !s["import.undated"])) {
      out.skipped++;
      continue;
    }
    known.add(source);
    let place: Reminder["place"] = null;
    if (a.place) {
      const name = a.place.trim();
      let p = [...doc.places, ...out.places].find((x) => isLive(x) && x.name.toLowerCase() === name.toLowerCase());
      if (!p) {
        const base = newReminder(now);
        // We were given a name, not a position. Guessing one would set an alarm in the wrong town.
        p = { id: base.id, createdAt: base.createdAt, updatedAt: base.updatedAt, deletedAt: null, name, address: name, lat: 0, lng: 0, radius: newPlaceRadius(s), unplaced: true };
        out.places.push(p);
      }
      place = { placeId: p.id, trigger: "arrive", again: false, firedAt: null };
    }
    out.reminders.push(newReminder(now, { title: a.title.trim() || "Reminder", notes: a.notes, dueAt: a.due === null || place ? null : iso(a.due), place, source }));
    if (s["import.delete"]) out.taken.push(a.id);
  }
  return out;
}
export const importRules = (s: Settings) => ({ list: s["import.list"].trim() || "Reminders", auto: s["import.auto"] });

/* -------------------------------------------------------------- AI lines */

export interface AiRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}
/** Null when it's off, not set up, or there are notes to say instead. */
export function aiRequest(r: Reminder, s: Settings): AiRequest | null {
  if (!s["voice.ai"] || !/^https?:\/\//.test(s["voice.aiUrl"]) || (r.notes.trim() && s["voice.notes"] === "notes")) return null;
  return {
    url: s["voice.aiUrl"],
    headers: { "content-type": "application/json", ...(s["voice.aiKey"] ? { authorization: `Bearer ${s["voice.aiKey"]}` } : {}) },
    body: JSON.stringify({ title: r.title, notes: null, level: Math.max(0, r.snoozes + { gentle: -2, standard: 0, savage: 3 }[s["voice.tone"]]) }),
  };
}
export function readAi(r: Reminder, reply: unknown): FreshLine | null {
  const text = typeof reply === "object" && reply !== null ? (reply as { body?: unknown }).body : null;
  return typeof text === "string" && text.trim() ? { snoozes: r.snoozes, text: text.trim().slice(0, 300) } : null;
}

