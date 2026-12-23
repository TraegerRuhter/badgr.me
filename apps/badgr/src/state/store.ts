/** The one copy of everything, on this device. Screens read it with `use`, and change it with `commit`. */
import { useSyncExternalStore } from 'react';
import {
  type Doc, type Key, type Settings, type Undo, appRules, applyUndo, change, cleanDoc, diff, emptyDoc, fromAlarmed, fromTasks, isAlarmed, iso, mergeDocs,
  resolve, setTimeZone, tidy,
} from '@alarmed/core';
import { kv, onOutside } from '../device/disk';

export interface State {
  doc: Doc;
  s: Settings;
  undos: { id: number; label: string; undo: Undo }[];
  /** The last save didn't fit. */
  unsaved: boolean;
}

const HEAD = 'badgr.head';
const slot = (x: string) => `badgr.doc.${x}`;

function readSlot(x: string): Doc | null {
  const raw = kv.get(slot(x));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { v?: unknown };
    return v.v === 2 ? cleanDoc(v, Date.now()) : null;
  } catch {
    return null;
  }
}

/** Two copies take turns, so a write that dies half way leaves the one before it untouched. */
function load(): Doc {
  const now = Date.now();
  const head = kv.get(HEAD) === 'b' ? 'b' : 'a';
  const have = readSlot(head) ?? readSlot(head === 'a' ? 'b' : 'a');
  if (have) return have;
  return fromBefore(now) ?? emptyDoc(now);
}

/** First run where Alarmed or the first badgr.me used to live. Their own storage is left as it was. */
function fromBefore(now: number): Doc | null {
  const parse = (key: string): unknown => {
    try {
      return JSON.parse(kv.get(key) ?? 'null');
    } catch {
      return null;
    }
  };
  const alarmed = parse('alarmed.v1');
  if (isAlarmed(alarmed)) return fromAlarmed(alarmed, now);
  const tasks = parse('alarmed.tasks');
  if (Array.isArray(tasks)) return fromTasks(tasks, parse('alarmed.settings'), now);
  return null;
}

let state: State;
const listeners = new Set<() => void>();

function settle(doc: Doc, patch: Partial<State> = {}): void {
  const s = state && state.doc.settings === doc.settings ? state.s : resolve(doc.settings);
  if (!state || s['time.zone'] !== state.s['time.zone']) setTimeZone(s['time.zone'] || null);
  state = { undos: state?.undos ?? [], unsaved: state?.unsaved ?? false, ...patch, doc, s };
  listeners.forEach((f) => f());
}

let dirty = false;
export function flush(): void {
  if (!dirty) return;
  dirty = false;
  const next = kv.get(HEAD) === 'a' ? 'b' : 'a';
  const ok = kv.set(slot(next), JSON.stringify(state.doc)) && kv.set(HEAD, next);
  if (ok === state.unsaved) settle(state.doc, { unsaved: !ok });
}
function save(): void {
  if (dirty) return;
  dirty = true;
  queueMicrotask(flush);
}

settle(load());
settle(tidy(state!.doc, state!.s, Date.now()));
if (kv.get(HEAD) === null) save();

onOutside((key) => {
  if (key !== HEAD) return;
  const theirs = readSlot(kv.get(HEAD) === 'b' ? 'b' : 'a');
  if (!theirs) return;
  absorb(theirs, 'tab');
});

export const get = (): State => state;
export function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
export function use<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state), () => pick(state));
}
export const useSettings = (): Settings => use((x) => x.s);

let undoId = 0;
/**
 * Change the document. With a label it can be undone, and the id to undo it with comes back.
 * Without one it's bookkeeping.
 */
export function commit(label: string | null, f: (doc: Doc, now: number, s: Settings) => Doc): number | null {
  const now = Date.now();
  const next = f(state.doc, now, state.s);
  if (next === state.doc) return null;
  let undos = state.undos;
  let id: number | null = null;
  if (label !== null) {
    id = ++undoId;
    undos = [...undos, { id, label, undo: diff(state.doc, next) }].slice(-appRules(state.s).undoDepth);
  }
  settle(next, { undos });
  save();
  return id;
}

/** Undo one thing, by id, or the last thing. Returns what it was. */
export function undo(id?: number): string | null {
  const u = id === undefined ? state.undos[state.undos.length - 1] : state.undos.find((x) => x.id === id);
  if (!u) return null;
  settle(applyUndo(state.doc, u.undo, Date.now()), { undos: state.undos.filter((x) => x !== u) });
  save();
  return u.label;
}

/** After erasing: nothing to go back to. */
export const forgetUndos = (): void => settle(state.doc, { undos: [] });

/**
 * Changes that came from somewhere else. Another tab has already written its own to this disk, so
 * there it's only worth writing what that tab didn't know. Another device's have never touched it.
 */
export function absorb(theirs: Doc, from: 'tab' | 'device'): boolean {
  const mineIsNews = mergeDocs(theirs, state.doc) !== theirs;
  const next = mergeDocs(state.doc, theirs);
  const changed = next !== state.doc;
  if (changed) settle(next);
  if (from === 'tab' ? mineIsNews : changed) save();
  return changed;
}

/** Swap everything, as when restoring a backup. Rows the backup doesn't have go to the trash. */
export function replaceAll(label: string, doc: Doc): number | null {
  return commit(label, (cur, now) => {
    let out = doc;
    for (const where of ['reminders', 'timers', 'categories', 'places'] as const) {
      const theirs = new Map((doc[where] as { id: string }[]).map((x) => [x.id, x]));
      const rows = (cur[where] as { id: string; deletedAt: string | null }[]).filter((x) => !theirs.has(x.id)).map((x) => (x.deletedAt ? x : { ...x, deletedAt: iso(now), updatedAt: iso(now) }));
      out = { ...out, [where]: [...(doc[where] as { updatedAt: string }[]).map((x) => ({ ...x, updatedAt: iso(now) })), ...rows] };
    }
    const keys = new Set([...Object.keys(cur.settings.values), ...Object.keys(doc.settings.values)]);
    return { ...out, settings: { values: doc.settings.values, at: { ...cur.settings.at, ...Object.fromEntries([...keys].map((k) => [k, iso(now)])) } } };
  });
}

export function setting<K extends Key>(key: K, value: Settings[K]): void {
  commit(null, (d, now) => {
    const bag = change(d.settings, key, value, iso(now));
    return bag === d.settings ? d : { ...d, settings: bag };
  });
}

export function housekeeping(now = Date.now()): void {
  commit(null, (d, _n, s) => tidy(d, s, now));
}
