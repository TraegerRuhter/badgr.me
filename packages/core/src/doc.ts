/** The document: cleaning whatever was stored, changing it with undo, merging two copies. */
import { catchUp } from "./actions";
import {
  COLLECTIONS, DEFAULT_NAG, EMPTY_RUN, NO_HEADS_UP, NO_REPEAT, NO_ROUNDS, type AtPlace, type Category, type Collection, type Doc,
  type Place, type Reminder, type Run, type SettingsBag, type Stamped, type Step, type Timer, emptyDoc, isLive, uid,
} from "./model";
import { KEYS, REGISTRY, same, salvage, type Settings } from "./settings";
import { DAY, iso, ms, stampAfter } from "./time";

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
  // Up to the year 2286. Anything past what a date can hold would throw wherever it was shown.
  const when = (v: unknown) => (typeof v === "number" && v > 0 && v < 1e13 ? v : null);
  const adds = (Array.isArray(u.adds) ? u.adds : []).filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite)).slice(0, 1_000);
  const run: Run = {
    startedAt: when(u.startedAt),
    bankedMs: between(u.bankedMs, 0, 1e13, 0),
    addedMs: between(u.addedMs, -1e12, 1e12, 0),
    gate: typeof u.gate === "number" ? whole(u.gate, 0, 1e6, 0) : null,
    ackAt: when(u.ackAt),
    ...(adds.length ? { adds: adds.map(([step, n]) => [whole(step, 0, 1e6, 0), between(n, -1e12, 1e12, 0)] as const) } : {}),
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

/** Two years. A device that has been in a drawer longer than that can have its say. */
const FORGET = 730 * DAY;
function cleanGone(value: unknown, now: number): Record<string, string> {
  return Object.fromEntries(Object.entries(obj(value)).map(([id, t]) => [id, date(t)]).filter((x): x is [string, string] => x[1] !== null && now - (ms(x[1]) as number) < FORGET));
}
/** Whether the trash has already let go of this, and nobody has touched it since. */
const isGone = (x: Stamped, gone: Record<string, string> | undefined): boolean => !!gone && gone[x.id] !== undefined && gone[x.id] >= x.updatedAt;

/** Turns anything into a document that every screen can draw. Keeps all it can, never throws. */
export function cleanDoc(value: unknown, now: number): Doc {
  const d = obj(value);
  const t = iso(now);
  const gone = cleanGone(d.gone, now);
  const some = Object.keys(gone).length > 0;
  const live = <T extends Stamped>(rows: T[]): T[] => (some ? rows.filter((x) => !isGone(x, gone)) : rows);
  return {
    v: 2,
    reminders: live(unique(d.reminders, cleanReminder, t)),
    timers: live(unique(d.timers, cleanTimer, t)),
    categories: Array.isArray(d.categories) ? live(unique(d.categories, cleanCategory, t)) : emptyDoc(now).categories,
    places: live(unique(d.places, cleanPlace, t)),
    settings: cleanSettings(d.settings),
    ...(some ? { gone } : {}),
  };
}

export const isDoc = (value: unknown): boolean => obj(value).v === 2 && Array.isArray(obj(value).reminders);

/* ----------------------------------------------------------- changing */

type RowOf<C extends Collection> = Doc[C][number];

/** Adds or replaces one row and stamps it. Time only moves forward, even if the phone's clock doesn't. */
export function put<C extends Collection>(doc: Doc, where: C, row: RowOf<C>, now: number): Doc {
  const list = doc[where] as Stamped[];
  const i = list.findIndex((x) => x.id === row.id);
  const next = { ...row, updatedAt: stampAfter(now, i < 0 ? doc.gone?.[row.id] : list[i].updatedAt) };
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

/** The rows and settings that differ, as they were and as they became. Undo is putting back what changed, freshly stamped. */
export interface Undo {
  rows: { where: Collection; id: string; before: Stamped | null; after: Stamped }[];
  settings: { key: string; before: unknown }[];
}

export function diff(before: Doc, after: Doc): Undo {
  const rows: Undo["rows"] = [];
  for (const where of COLLECTIONS) {
    if (before[where] === after[where]) continue;
    const old = new Map((before[where] as Stamped[]).map((x) => [x.id, x]));
    for (const x of after[where] as Stamped[]) if (old.get(x.id) !== x) rows.push({ where, id: x.id, before: old.get(x.id) ?? null, after: x });
  }
  const keys = new Set([...Object.keys(before.settings.values), ...Object.keys(after.settings.values)]);
  const settings = [...keys].filter((k) => !same(before.settings.values[k], after.settings.values[k])).map((key) => ({ key, before: before.settings.values[key] }));
  return { rows, settings };
}

export function applyUndo(doc: Doc, u: Undo, now: number): Doc {
  let out = doc;
  for (const { where, id, before, after } of u.rows) {
    if (!before) {
      out = remove(out, where, id, now);
      continue;
    }
    // Whatever else has happened to it since isn't what's being taken back.
    const current = (out[where] as Stamped[]).find((x) => x.id === id);
    out = put(out, where, (current ? carry(after, before, current) : before) as RowOf<typeof where>, now);
  }
  if (u.settings.length) {
    const values = { ...out.settings.values };
    const at = { ...out.settings.at };
    for (const { key, before } of u.settings) {
      if (before === undefined) delete values[key];
      else values[key] = before;
      at[key] = stampAfter(now, at[key]);
    }
    out = { ...out, settings: { values, at } };
  }
  return out;
}

/** When it rings and how far it's got. Changed together or not at all: half of one and half of the other is no time anyone chose. */
const TIMES: readonly string[] = ["dueAt", "anchorAt", "slotAt", "snoozedUntil", "rounds", "roundBase", "roundIndex"];
const COURSE: readonly string[] = ["kind", "seconds", "since", "steps", "loops", "handsFree", "run"];

/** The difference between two versions of a row, made to a third. */
function carry<T extends Stamped>(from: T, to: T, current: T): T {
  const [f, t] = [from, to] as unknown as [Raw, Raw];
  const out: Raw = { ...(current as unknown as Raw) };
  const changed = (k: string) => !same(f[k], t[k]);
  const group = "dueAt" in to ? TIMES : "steps" in to ? COURSE : [];
  const moved = group.some(changed);
  for (const k of new Set([...Object.keys(f), ...Object.keys(t)])) {
    if (group.includes(k) ? moved : changed(k)) out[k] = t[k];
  }
  // A new time for something that has been finished since means it isn't finished.
  if (moved && "completedAt" in t) out.completedAt = t.completedAt;
  return { ...out, updatedAt: current.updatedAt } as unknown as T;
}

/**
 * What someone changed in an editor, on top of whatever happened to the row while it was open. It may
 * have rung and been finished, or been ticked off on another device; saving a new title mustn't undo that.
 */
export function rebase<T extends Reminder | Timer>(from: T, mine: T, current: T | undefined): T {
  if (!current || current === from) return mine;
  return { ...carry(from, mine, current), deletedAt: null };
}

/** Swap everything for a backup. What it doesn't have goes to the trash, and all of it counts as changed now. */
export function replaceDoc(cur: Doc, next: Doc, now: number): Doc {
  const out: Doc = { ...next };
  const gone = { ...next.gone, ...cur.gone };
  for (const where of COLLECTIONS) {
    const mine = new Map((cur[where] as Stamped[]).map((x) => [x.id, x]));
    const theirs = next[where] as Stamped[];
    const back = theirs.map((x) => ({ ...x, updatedAt: stampAfter(now, mine.get(x.id)?.updatedAt ?? gone[x.id]) }));
    const has = new Set(theirs.map((x) => x.id));
    const rest = [...mine.values()].filter((x) => !has.has(x.id)).map((x) => (x.deletedAt ? x : { ...x, deletedAt: iso(now), updatedAt: stampAfter(now, x.updatedAt) }));
    (out as unknown as Record<string, unknown>)[where] = [...back, ...rest];
  }
  // What's only about this device, like where its home server is, stays as it is here.
  const local = (k: string) => k in REGISTRY && "local" in REGISTRY[k as keyof typeof REGISTRY];
  const values = {
    ...Object.fromEntries(Object.entries(next.settings.values).filter(([k]) => !local(k) || !(k in cur.settings.at || k in cur.settings.values))),
    ...Object.fromEntries(Object.entries(cur.settings.values).filter(([k]) => local(k))),
  };
  const at = { ...cur.settings.at };
  for (const k of new Set([...Object.keys(cur.settings.values), ...Object.keys(values)])) if (!same(values[k], cur.settings.values[k])) at[k] = stampAfter(now, at[k]);
  return { ...out, settings: { values, at }, ...(Object.keys(gone).length ? { gone } : {}) };
}

/** Things that happen by themselves: auto-finishing, emptying the trash, clearing old done ones. */
export function tidy(doc: Doc, s: Settings, now: number): Doc {
  let out = doc;
  for (const r of doc.reminders) {
    const { row, at } = catchUp(r, now, s);
    // Stamped with when it rang, not when we noticed: something you changed on another device since then still wins.
    if (row !== r) out = put(out, "reminders", row, at);
  }
  const keepDone = s["keep.done"];
  if (keepDone > 0) {
    for (const r of out.reminders) {
      if (isLive(r) && r.completedAt && now - (ms(r.completedAt) ?? now) > keepDone * DAY) out = remove(out, "reminders", r.id, now);
    }
  }
  const cutoff = now - s["keep.trash"] * DAY;
  const old = (x: Stamped) => x.deletedAt !== null && (ms(x.deletedAt) ?? now) < cutoff;
  for (const where of COLLECTIONS) {
    const list = out[where] as Stamped[];
    const rid = list.filter(old);
    if (rid.length) out = { ...out, [where]: list.filter((x) => !old(x)), gone: { ...out.gone, ...Object.fromEntries(rid.map((x) => [x.id, x.updatedAt])) } };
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
  const news = Object.entries(b.gone ?? {}).filter(([id, t]) => !((a.gone?.[id] ?? "") >= t));
  if (news.length) out.gone = { ...a.gone, ...Object.fromEntries(news) };
  const { gone } = out;
  for (const where of COLLECTIONS) {
    const rows = new Map((a[where] as Stamped[]).map((x) => [x.id, x]));
    let changed = false;
    if (news.length) for (const x of a[where] as Stamped[]) if (isGone(x, gone)) changed = rows.delete(x.id);
    for (const x of b[where] as Stamped[]) {
      if (isGone(x, gone)) continue;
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
  return changed || news.length || COLLECTIONS.some((w) => out[w] !== a[w]) ? out : a;
}

/** What leaves this device: everything but the settings that are only about it. */
export function shareable(doc: Doc, withSettings: boolean): Doc {
  const keep = (rec: Record<string, unknown>) =>
    withSettings ? Object.fromEntries(Object.entries(rec).filter(([k]) => k in REGISTRY && !("local" in REGISTRY[k as keyof typeof REGISTRY]))) : {};
  return { ...doc, settings: { values: keep(doc.settings.values), at: keep(doc.settings.at) as Record<string, string> } };
}
