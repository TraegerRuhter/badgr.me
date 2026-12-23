/** The document: cleaning whatever was stored, changing it with undo, merging two copies. */
import { catchUp } from "./actions";
import {
  COLLECTIONS, DEFAULT_NAG, EMPTY_RUN, NO_HEADS_UP, NO_REPEAT, NO_ROUNDS, type AtPlace, type Category, type Collection, type Doc,
  type Place, type Reminder, type Run, type SettingsBag, type Stamped, type Step, type Timer, emptyDoc, isLive, uid,
} from "./model";
import { KEYS, REGISTRY, same, salvage, type Settings } from "./settings";
import { DAY, iso, ms } from "./time";

/* ----------------------------------------------------------- cleaning */

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Raw) : {});
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const strOr = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d);
const date = (v: unknown): string | null => (typeof v === "string" && ms(v) !== null ? iso(ms(v) as number) : null);
const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
function between(v: unknown, lo: number, hi: number, d: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
}
const whole = (v: unknown, lo: number, hi: number, d: number): number => Math.round(between(v, lo, hi, d));

function stamped(r: Raw, now: string): Stamped | null {
  const id = strOr(r.id);
  if (!id) return null;
  const updatedAt = date(r.updatedAt) ?? date(r.createdAt) ?? now;
  return { id, createdAt: date(r.createdAt) ?? updatedAt, updatedAt, deletedAt: date(r.deletedAt) };
}

export function cleanReminder(value: unknown, now: string): Reminder | null {
  const r = obj(value);
  const base = stamped(r, now);
  if (!base) return null;
  const n = obj(r.nag);
  const p = obj(r.repeat);
  const o = obj(r.rounds);
  const h = obj(r.headsUp);
  const l = obj(r.place);
  const dueAt = date(r.dueAt);
  const place: AtPlace | null = strOr(l.placeId)
    ? { placeId: str(l.placeId), trigger: oneOf(l.trigger, ["arrive", "leave"], "arrive"), again: bool(l.again, false), firedAt: date(l.firedAt) }
    : null;
  return {
    ...base,
    title: str(r.title).slice(0, 2_000),
    notes: str(r.notes).slice(0, 100_000),
    categoryId: strOr(r.categoryId),
    priority: whole(r.priority, 0, 3, 0) as Reminder["priority"],
    dueAt,
    anchorAt: date(r.anchorAt) ?? dueAt,
    slotAt: date(r.slotAt) ?? dueAt,
    snoozedUntil: date(r.snoozedUntil),
    snoozes: whole(r.snoozes, 0, 1e6, 0),
    completedAt: date(r.completedAt),
    pausedAt: date(r.pausedAt),
    nag: {
      mode: oneOf(n.mode, ["default", "off", "on"], "default"),
      everyMin: between(n.everyMin, 1, 43_200, DEFAULT_NAG.everyMin),
      times: n.times === null ? null : whole(n.times, 1, 1_000, 6),
      escalate: oneOf(n.escalate, ["none", "tighten", "louder", "both"], "none"),
      until: date(n.until),
    },
    snoozeMin: typeof r.snoozeMin === "number" ? whole(r.snoozeMin, 1, 43_200, 15) : null,
    repeat: {
      unit: oneOf(p.unit, ["none", "hour", "day", "week", "month", "year"], NO_REPEAT.unit),
      every: whole(p.every, 1, 999, 1),
      days: Array.isArray(p.days) ? [...new Set(p.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [],
      monthBy: oneOf(p.monthBy, ["date", "weekday", "last"], "date"),
      from: oneOf(p.from, ["schedule", "done"], "schedule"),
      end: oneOf(p.end, ["never", "now", "date", "count"], "never"),
      endDate: date(p.endDate),
      endCount: whole(p.endCount, 1, 9_999, 10),
      left: typeof p.left === "number" ? whole(p.left, 0, 9_999, 0) : null,
      auto: bool(p.auto, false),
    },
    rounds: {
      on: bool(o.on, false),
      everyMin: between(o.everyMin, 1, 1_440, NO_ROUNDS.everyMin),
      end: oneOf(o.end, ["day", "count", "duration"], "day"),
      count: whole(o.count, 1, 500, NO_ROUNDS.count),
      durationMin: between(o.durationMin, 1, 43_200, NO_ROUNDS.durationMin),
      mode: oneOf(o.mode, ["clock", "after"], "clock"),
      auto: bool(o.auto, false),
    },
    roundBase: date(r.roundBase),
    roundIndex: whole(r.roundIndex, 0, 1e6, 0),
    headsUp: {
      on: bool(h.on, false),
      amount: whole(h.amount, 1, 999, NO_HEADS_UP.amount),
      unit: oneOf(h.unit, ["minutes", "hours", "days", "weeks"], "minutes"),
      melody: str(h.melody, NO_HEADS_UP.melody),
      show: bool(h.show, true),
      sound: bool(h.sound, true),
    },
    melody: strOr(r.melody),
    show: bool(r.show, true),
    sound: bool(r.sound, true),
    place,
    doneCount: whole(r.doneCount, 0, 1e9, 0),
    source: strOr(r.source),
  };
}

export function cleanTimer(value: unknown, now: string): Timer | null {
  const t = obj(value);
  const base = stamped(t, now);
  if (!base) return null;
  const u = obj(t.run);
  const when = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
  const run: Run = {
    startedAt: when(u.startedAt),
    bankedMs: between(u.bankedMs, 0, 1e13, 0),
    addedMs: between(u.addedMs, -1e12, 1e12, 0),
    gate: typeof u.gate === "number" ? whole(u.gate, 0, 1e6, 0) : null,
    ackAt: when(u.ackAt),
  };
  const steps: Step[] = (Array.isArray(t.steps) ? t.steps : []).slice(0, 500).map((x) => {
    const q = obj(x);
    return { id: strOr(q.id) ?? uid(), title: str(q.title).slice(0, 500), seconds: whole(q.seconds, 0, 8_640_000, 60) };
  });
  return {
    ...base,
    title: str(t.title).slice(0, 2_000),
    notes: str(t.notes).slice(0, 100_000),
    categoryId: strOr(t.categoryId),
    kind: oneOf(t.kind, ["down", "up", "queue"], "down"),
    seconds: whole(t.seconds, 0, 8_640_000, 300),
    since: date(t.since),
    steps,
    loops: whole(t.loops, 1, 999, 1),
    handsFree: bool(t.handsFree, true),
    melody: strOr(t.melody),
    run: Object.keys(u).length ? run : { ...EMPTY_RUN },
  };
}

function cleanCategory(value: unknown, now: string): Category | null {
  const c = obj(value);
  const base = stamped(c, now);
  return base && { ...base, name: str(c.name, "Category").slice(0, 200), color: /^#[0-9a-f]{6}$/i.test(str(c.color)) ? str(c.color) : "#9BA0A8", scope: oneOf(c.scope, ["reminder", "timer"], "reminder") };
}

function cleanPlace(value: unknown, now: string): Place | null {
  const p = obj(value);
  const base = stamped(p, now);
  if (!base) return null;
  const ok = typeof p.lat === "number" && typeof p.lng === "number" && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
  return { ...base, name: str(p.name, "Place").slice(0, 200), address: str(p.address).slice(0, 500), lat: ok ? (p.lat as number) : 0, lng: ok ? (p.lng as number) : 0, radius: between(p.radius, 25, 50_000, 150), unplaced: !ok || bool(p.unplaced, false) };
}

export function cleanSettings(value: unknown): SettingsBag {
  const bag = obj(value);
  const values = obj(bag.values);
  const at = obj(bag.at);
  const out: SettingsBag = { values: {}, at: {} };
  for (const key of KEYS) {
    if (key in values) {
      const v = salvage(REGISTRY[key], values[key]);
      if (v !== null && !same(v, REGISTRY[key].default)) out.values[key] = v;
    }
    const t = date(at[key]);
    if (t) out.at[key] = t;
  }
  return out;
}

function unique<T extends Stamped>(rows: unknown, clean: (v: unknown, now: string) => T | null, now: string): T[] {
  const seen = new Map<string, T>();
  for (const raw of Array.isArray(rows) ? rows : []) {
    const x = clean(raw, now);
    if (x && (!seen.has(x.id) || newer(x, seen.get(x.id) as T))) seen.set(x.id, x);
  }
  return [...seen.values()];
}

/** Turns anything into a document that every screen can draw. Keeps all it can, never throws. */
export function cleanDoc(value: unknown, now: number): Doc {
  const d = obj(value);
  const t = iso(now);
  return {
    v: 2,
    reminders: unique(d.reminders, cleanReminder, t),
    timers: unique(d.timers, cleanTimer, t),
    categories: Array.isArray(d.categories) ? unique(d.categories, cleanCategory, t) : emptyDoc(now).categories,
    places: unique(d.places, cleanPlace, t),
    settings: cleanSettings(d.settings),
  };
}

export const isDoc = (value: unknown): boolean => obj(value).v === 2 && Array.isArray(obj(value).reminders);

/* ----------------------------------------------------------- changing */

type RowOf<C extends Collection> = Doc[C][number];

/** Adds or replaces one row and stamps it. Time only moves forward, even if the phone's clock doesn't. */
export function put<C extends Collection>(doc: Doc, where: C, row: RowOf<C>, now: number): Doc {
  const list = doc[where] as Stamped[];
  const i = list.findIndex((x) => x.id === row.id);
  const before = i < 0 ? 0 : (ms(list[i].updatedAt) ?? 0);
  const next = { ...row, updatedAt: iso(Math.max(now, before + 1)) };
  return { ...doc, [where]: i < 0 ? [...list, next] : list.map((x, j) => (j === i ? next : x)) };
}

export function edit<C extends Collection>(doc: Doc, where: C, id: string, f: (row: RowOf<C>) => RowOf<C>, now: number): Doc {
  const row = (doc[where] as RowOf<C>[]).find((x) => x.id === id);
  if (!row) return doc;
  const next = f(row);
  return next === row ? doc : put(doc, where, next, now);
}

export const remove = <C extends Collection>(doc: Doc, where: C, id: string, now: number): Doc =>
  edit(doc, where, id, (r) => ({ ...r, deletedAt: iso(now) }), now);

/** The rows and settings that differ, as they were. Undo is putting these back, freshly stamped. */
export interface Undo {
  rows: { where: Collection; id: string; before: Stamped | null }[];
  settings: { key: string; before: unknown }[];
}

export function diff(before: Doc, after: Doc): Undo {
  const rows: Undo["rows"] = [];
  for (const where of COLLECTIONS) {
    if (before[where] === after[where]) continue;
    const old = new Map((before[where] as Stamped[]).map((x) => [x.id, x]));
    for (const x of after[where] as Stamped[]) if (old.get(x.id) !== x) rows.push({ where, id: x.id, before: old.get(x.id) ?? null });
  }
  const keys = new Set([...Object.keys(before.settings.values), ...Object.keys(after.settings.values)]);
  const settings = [...keys].filter((k) => !same(before.settings.values[k], after.settings.values[k])).map((key) => ({ key, before: before.settings.values[key] }));
  return { rows, settings };
}

export function applyUndo(doc: Doc, u: Undo, now: number): Doc {
  let out = doc;
  for (const { where, id, before } of u.rows) {
    out = before ? put(out, where, before as RowOf<typeof where>, now) : remove(out, where, id, now);
  }
  if (u.settings.length) {
    const values = { ...out.settings.values };
    const at = { ...out.settings.at };
    for (const { key, before } of u.settings) {
      if (before === undefined) delete values[key];
      else values[key] = before;
      at[key] = iso(now);
    }
    out = { ...out, settings: { values, at } };
  }
  return out;
}

/** Things that happen by themselves: auto-finishing, emptying the trash, clearing old done ones. */
export function tidy(doc: Doc, s: Settings, now: number): Doc {
  let out = doc;
  for (const r of doc.reminders) {
    const next = catchUp(r, now, s);
    if (next !== r) out = put(out, "reminders", next, now);
  }
  const keepDone = s["keep.done"];
  if (keepDone > 0) {
    for (const r of out.reminders) {
      if (isLive(r) && r.completedAt && now - (ms(r.completedAt) ?? now) > keepDone * DAY) out = remove(out, "reminders", r.id, now);
    }
  }
  const cutoff = now - s["keep.trash"] * DAY;
  for (const where of COLLECTIONS) {
    const list = out[where] as Stamped[];
    if (list.some((x) => x.deletedAt && (ms(x.deletedAt) ?? now) < cutoff)) {
      out = { ...out, [where]: list.filter((x) => !(x.deletedAt && (ms(x.deletedAt) ?? now) < cutoff)) };
    }
  }
  return out;
}

export function trash(doc: Doc): { where: Collection; row: Stamped & { title?: string; name?: string } }[] {
  return COLLECTIONS.flatMap((where) => (doc[where] as Stamped[]).filter((x) => x.deletedAt).map((row) => ({ where, row }))).sort(
    (a, b) => (ms(b.row.deletedAt) ?? 0) - (ms(a.row.deletedAt) ?? 0),
  );
}

/* ------------------------------------------------------------ merging */

/** Same content, same text, whatever order the keys were made in. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join()}]`;
  if (typeof v !== "object" || v === null) return JSON.stringify(v) ?? "null";
  const o = v as Raw;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join()}}`;
}

/** Last edit wins. A dead heat goes to whichever sorts higher, so both sides pick the same one. */
function newer(a: Stamped, b: Stamped): boolean {
  const d = (ms(a.updatedAt) ?? 0) - (ms(b.updatedAt) ?? 0);
  return d !== 0 ? d > 0 : canon(a) > canon(b);
}

/** Same answer whichever way round, and merging twice changes nothing. */
export function mergeDocs(a: Doc, b: Doc): Doc {
  const out: Doc = { ...a };
  for (const where of COLLECTIONS) {
    const rows = new Map((a[where] as Stamped[]).map((x) => [x.id, x]));
    let changed = false;
    for (const x of b[where] as Stamped[]) {
      const mine = rows.get(x.id);
      if (!mine || (mine !== x && newer(x, mine))) {
        rows.set(x.id, x);
        changed = true;
      }
    }
    if (changed) (out as unknown as Record<string, unknown>)[where] = [...rows.values()];
  }
  const values = { ...a.settings.values };
  const at = { ...a.settings.at };
  let changed = false;
  for (const key of Object.keys(b.settings.at)) {
    const [ta, tb] = [ms(at[key]) ?? 0, ms(b.settings.at[key]) ?? 0];
    const tie = ta === tb && canon(b.settings.values[key]) > canon(values[key]);
    if (tb > ta || tie) {
      if (key in b.settings.values) values[key] = b.settings.values[key];
      else delete values[key];
      at[key] = b.settings.at[key];
      changed = true;
    }
  }
  if (changed) out.settings = { values, at };
  return changed || COLLECTIONS.some((w) => out[w] !== a[w]) ? out : a;
}

/** What leaves this device: everything but the settings that are only about it. */
export function shareable(doc: Doc, withSettings: boolean): Doc {
  const keep = (rec: Record<string, unknown>) =>
    withSettings ? Object.fromEntries(Object.entries(rec).filter(([k]) => k in REGISTRY && !("local" in REGISTRY[k as keyof typeof REGISTRY]))) : {};
  return { ...doc, settings: { values: keep(doc.settings.values), at: keep(doc.settings.at) as Record<string, string> } };
}
