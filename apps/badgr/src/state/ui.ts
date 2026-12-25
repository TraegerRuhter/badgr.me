/** What's on screen: the tab, what's open over it, messages, and anything ringing. None of it is saved. */
import { useSyncExternalStore } from 'react';
import { Dimensions } from 'react-native';
import type { Alert, Place, Reminder, Timer } from '@alarmed/core';
import { appRules, blankReminder, blankTimer, isLive, newPlaceRadius, stamp, uid } from '@alarmed/core';
import { onBack, pushed, readTab, showTab } from '../device/history';
import { kv } from '../device/disk';
import { commit, get as store, undo } from './store';

export type Tab = 'reminders' | 'places' | 'timers' | 'settings';
export const TABS: readonly Tab[] = ['reminders', 'places', 'timers', 'settings'];

export type Overlay = { key: number } & (
  /** `base` is the row as it was when editing began, when that isn't the draft itself. */
  | { kind: 'reminder'; draft: Reminder; isNew: boolean; start?: 'notes' | 'place'; base?: Reminder }
  | { kind: 'timer'; draft: Timer; isNew: boolean; base?: Timer }
  | { kind: 'place'; draft: Place; isNew: boolean; base?: Place; then?: (id: string) => void }
  | { kind: 'notes'; id: string; of: 'reminders' | 'timers' }
  | { kind: Simple }
);
export type Simple = 'trash' | 'backups' | 'categories' | 'help' | 'checkup' | 'queue' | 'sync' | 'apple' | 'missed' | 'move';
type Fresh = Overlay extends infer O ? (O extends { key: number } ? Omit<O, 'key'> : never) : never;

export interface Toast {
  id: number;
  text: string;
  undoId: number | null;
  action?: { label: string; run: () => void };
  bad?: boolean;
  ms: number;
}

export interface Ui {
  tab: Tab;
  overlays: Overlay[];
  toast: Toast | null;
  /** Ids ticked for a bulk edit, or null when not picking. */
  picked: readonly string[] | null;
  query: string | null;
  showDone: boolean;
  ringing: Alert[];
  missed: Alert[];
  /** What's being looked for in Settings. */
  settingQuery: string;
}

let ui: Ui = {
  tab: readTab(TABS) ?? 'reminders', overlays: [], toast: null, picked: null, query: null, showDone: false, ringing: [], missed: [], settingQuery: '',
};
const listeners = new Set<() => void>();
export function setUi(patch: Partial<Ui>): void {
  ui = { ...ui, ...patch };
  listeners.forEach((f) => f());
}
export const getUi = (): Ui => ui;
export function useUi<T>(pick: (u: Ui) => T): T {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => pick(ui),
    () => pick(ui),
  );
}

export function goTab(tab: Tab): void {
  if (tab === ui.tab) return;
  showTab(tab);
  setUi({ tab, picked: null, query: null });
}

/** From here up there's room for a panel beside the list, and the list stays in use while it's open. */
export const BESIDE = 1000;
/** Open with something in it that would be missed. */
export const halfWritten = new Set<number>();
let instead = false;

let key = 0;
export function open(o: Fresh): void {
  // Looked at one thing and then at another: the first gives way, unless you had started changing it.
  const stay = instead ? ui.overlays.filter((x) => halfWritten.has(x.key)) : ui.overlays;
  setUi({ overlays: [...stay, { ...o, key: ++key } as Overlay] });
  pushed(ui.overlays.length);
}
export function close(which?: number): void {
  if (!ui.overlays.length) return;
  const next = which === undefined ? ui.overlays.slice(0, -1) : ui.overlays.filter((o) => o.key !== which);
  if (next.length === ui.overlays.length) return;
  setUi({ overlays: next });
  if (!goingBack) pushed(next.length);
}
/** Out of the way for something that just rang, but never at the price of something half written. */
export function clearTheWay(): void {
  const keep = ui.overlays.filter((o) => o.kind === 'reminder' || o.kind === 'timer' || o.kind === 'place');
  if (keep.length === ui.overlays.length) return;
  setUi({ overlays: keep });
  pushed(keep.length);
}

const leavers = new Map<number, () => void>();
/** How a sheet wants to be left: an editor offers your changes back, a second step goes to the first. */
export function onLeave(which: number, f: () => void): () => void {
  leavers.set(which, f);
  return () => void leavers.delete(which);
}
let goingBack = false;
onBack((depth) => {
  goingBack = true;
  for (const o of ui.overlays.slice(depth).reverse()) (leavers.get(o.key) ?? (() => close(o.key)))();
  goingBack = false;
  // It may have stayed, one step back.
  pushed(ui.overlays.length);
});

/* -------------------------------------------------------------- messages */

let toastId = 0;
export function say(text: string, more: Partial<Omit<Toast, 'id' | 'text'>> = {}): void {
  setUi({ toast: { id: ++toastId, text, undoId: null, ms: Math.max(more.undoId || more.action ? appRules(store().s).undoMs : 3500, Math.min(9000, text.length * 65)), ...more } });
}
export const hush = (id: number): void => {
  if (ui.toast?.id === id) setUi({ toast: null });
};

/** Change something, say so, and offer it back. */
export function act(label: string, f: Parameters<typeof commit>[1]): number | null {
  const id = commit(label, f);
  if (id !== null) say(label, { undoId: id });
  return id;
}
export function undoNow(id?: number): void {
  const what = undo(id);
  if (what !== null) say('Undone', { ms: 1800 });
}

/* -------------------------------------------------------- opening things */

/** Already writing a new one, and asked for a new one. */
const already = (kind: Overlay['kind'], patch: object): boolean => {
  const top = ui.overlays[ui.overlays.length - 1];
  return instead && !Object.keys(patch).length && top?.kind === kind && 'isNew' in top && top.isNew && halfWritten.has(top.key);
};
export function addReminder(patch: Partial<Reminder> = {}, start?: 'notes' | 'place'): void {
  if (already('reminder', patch)) return;
  const now = Date.now();
  open({ kind: 'reminder', isNew: true, draft: { ...blankReminder(now, store().s), ...patch }, start });
}
export function addTimer(patch: Partial<Timer> = {}): void {
  if (already('timer', patch)) return;
  open({ kind: 'timer', isNew: true, draft: { ...blankTimer(Date.now(), store().s), ...patch } });
}
export function addPlace(then?: (id: string) => void): void {
  open({ kind: 'place', isNew: true, then, draft: { ...stamp(Date.now()), id: uid(), name: '', address: '', lat: 0, lng: 0, radius: newPlaceRadius(store().s), unplaced: true } });
}
export function edit(id: string): void {
  const top = ui.overlays[ui.overlays.length - 1];
  if (top && (top.kind === 'reminder' || top.kind === 'timer') && !top.isNew && top.draft.id === id) return;
  const { doc } = store();
  const r = doc.reminders.find((x) => x.id === id && isLive(x));
  if (r) return open({ kind: 'reminder', isNew: false, draft: r });
  const t = doc.timers.find((x) => x.id === id && isLive(x));
  if (t) open({ kind: 'timer', isNew: false, draft: t });
}

/** The same, asked for from the page and not from inside something that's open. Beside a list, that's a change of subject. */
const fromPage = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => {
  instead = Dimensions.get('window').width >= BESIDE;
  f(...a);
  instead = false;
};
export const page = { open: fromPage(open), edit: fromPage(edit), addReminder: fromPage(addReminder), addTimer: fromPage(addTimer), addPlace: fromPage(addPlace) };

/** Which sections are folded shut, remembered. */
const FOLDED = 'badgr.folded';
let folded: readonly string[] = (() => {
  try {
    const v: unknown = JSON.parse(kv.get(FOLDED) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
})();
export const isFolded = (id: string): boolean => folded.includes(id);
export function toggleFold(id: string): void {
  folded = isFolded(id) ? folded.filter((x) => x !== id) : [...folded, id];
  kv.set(FOLDED, JSON.stringify(folded));
  setUi({});
}
export const useFolded = (): readonly string[] => {
  useUi((u) => u);
  return folded;
};
