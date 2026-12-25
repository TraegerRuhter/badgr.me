/** The one copy of everything, on this device. Screens read it with `use`, and change it with `commit`. */
import { useSyncExternalStore } from 'react';
import {
  type Doc, type Key, type Settings, type Undo, appRules, applyUndo, change, cleanDoc, diff, emptyDoc, fromAlarmed, fromTasks, isAlarmed, iso, mergeDocs,
  replaceDoc, resolve, setTimeZone, tidy,
} from '@alarmed/core';
import { SHARED, kv, onOutside } from '../device/disk';

export interface State {
  doc: Doc;
  s: Settings;
  undos: { id: number; label: string; undo: Undo }[];
  /** The last save didn't fit. */
  unsaved: boolean;
}

const HEAD = 'badgr.head';
const slot = (x: string) => `badgr.doc.${x}`;

function read(raw: string | null): Doc | null {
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
  const have = read(kv.get(slot(head))) ?? read(kv.get(slot(head === 'a' ? 'b' : 'a')));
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
/** What this page last wrote or read. Anything else on the disk is another tab's doing. Null where there are no tabs. */
let known: string | null = null;
export function flush(): void {
  if (!dirty) return;
  catchUp();
  dirty = false;
  const next = kv.get(HEAD) === 'a' ? 'b' : 'a';
  const text = JSON.stringify(state.doc);
  const ok = kv.set(slot(next), text) && kv.set(HEAD, next);
  if (ok && SHARED) known = text;
  if (ok === state.unsaved) settle(state.doc, { unsaved: !ok });
}
/** Take in what another tab wrote while this one was asleep, or in the very same moment. */
function catchUp(): void {
  if (known === null) return;
  const raw = kv.get(slot(kv.get(HEAD) === 'b' ? 'b' : 'a'));
  if (raw === null || raw === known) return;
  known = raw;
  const theirs = read(raw);
  if (theirs) absorb(theirs, 'tab');
}
function save(): void {
  if (dirty) return;
  dirty = true;
  queueMicrotask(flush);
}

// Nothing is tidied yet: what rang while badgr.me was closed has to be noticed before it's moved on.
settle(load());
if (SHARED) known = kv.get(slot(kv.get(HEAD) === 'b' ? 'b' : 'a')) ?? '';
if (kv.get(HEAD) === null) save();

// The copy itself, not just the note saying which is newest: two tabs writing at once leave that note the same.
onOutside((key, value) => {
  if (key === null) return catchUp();
  if (key !== slot('a') && key !== slot('b')) return;
  known = value;
  const theirs = read(value);
  if (theirs) absorb(theirs, 'tab');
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
  // The word that another tab has changed something may still be on its way. Look, rather than save over it.
  catchUp();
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
  catchUp();
  settle(applyUndo(state.doc, u.undo, Date.now()), { undos: state.undos.filter((x) => x !== u) });
  save();
  return u.label;
}

/** After erasing: nothing to go back to, and neither of the two copies still says what there was. */
export function forgetPast(): void {
  settle(state.doc, { undos: [] });
  for (let i = 0; i < 2; i++) {
    dirty = true;
    flush();
  }
}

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
  return commit(label, (cur, now) => replaceDoc(cur, doc, now));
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
