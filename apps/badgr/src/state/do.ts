/** Everything you can do to a reminder or a timer, each with its message and its way back. */
import {
  acknowledge, addTime, aiRequest, appRules, crossed, doneMelody, edit, finish, fireTime, nudge, pause, put, readAi, remove, reopen, reset, sayDuration, sayTimer, sayWhen, setDue, skip,
  rebase, snoozeMinutes, snoozeUntil, soundPlan, stamp, start, togglePause, tomorrowMorning, uid, viewTimer, type FreshLine, type Reminder, type Timer, MIN,
} from '@alarmed/core';
import { feel } from '../device/feel';
import { kv } from '../device/disk';
import { play } from '../device/sound';
import { shareText } from '../device/files';
import { act, open, say } from './ui';
import { commit, get } from './store';

const name = (x: { title: string }): string => (x.title ? `“${x.title.length > 32 ? `${x.title.slice(0, 30).trimEnd()}…` : x.title}”` : 'It');
const many = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
const find = (id: string): Reminder | undefined => get().doc.reminders.find((r) => r.id === id);
const findTimer = (id: string): Timer | undefined => get().doc.timers.find((t) => t.id === id);

/* ------------------------------------------------------------- reminders */

/** A second tap that lands before the row has moved on would finish tomorrow's as well. */
const justDone = new Map<string, number>();
export function done(list: readonly string[]): void {
  const { s } = get();
  const now = Date.now();
  const ids = [...new Set(list)].filter((id) => Math.abs(now - (justDone.get(id) ?? 0)) > 600);
  const first = find(ids[0]);
  if (!first) return;
  const next = fireTime(finish(first, now, s));
  const over = finish(first, now, s).completedAt !== null;
  const label = ids.length > 1 ? `${many(ids.length, 'reminder')} done` : over || next === null ? `${name(first)} done` : `Done. Next: ${sayWhen(next, now, s)}`;
  justDone.clear();
  ids.forEach((id) => justDone.set(id, now));
  feel('done');
  const tune = doneMelody(s);
  if (tune) void play(tune, { ...soundPlan(s), loops: 1, fadeMs: 0 });
  act(label, (d, t, set) => ids.reduce((doc, id) => edit(doc, 'reminders', id, (r) => finish(r, t, set), t), d));
}

export function undone(id: string): void {
  const r = find(id);
  if (r) act(`${name(r)} is back`, (d, t) => edit(d, 'reminders', id, reopen, t));
}

export function snooze(ids: readonly string[], until?: number): void {
  const { s } = get();
  const now = Date.now();
  const first = find(ids[0]);
  if (!first) return;
  const at = (r: Reminder, t: number) => until ?? t + snoozeMinutes(r, s) * MIN;
  const when = at(first, now);
  const label = `${ids.length > 1 ? many(ids.length, 'reminder') : name(first)} snoozed ${when - now < 12 * 60 * MIN ? `for ${sayDuration((when - now) / MIN)}` : `until ${sayWhen(when, now, s)}`}`;
  act(label, (d, t) => ids.reduce((doc, id) => edit(doc, 'reminders', id, (r) => (r.completedAt ? r : snoozeUntil(r, at(r, t))), t), d));
  ids.forEach((id) => void askAi(id));
}
export function snoozeTomorrow(id: string): void {
  snooze([id], tomorrowMorning(Date.now(), get().s));
}

export function shift(ids: readonly string[], minutes: number): void {
  const { s } = get();
  const now = Date.now();
  const first = find(ids[0]);
  if (!first) return;
  feel('tick');
  const to = fireTime(nudge(first, minutes, now, s));
  const label = ids.length > 1 ? `${many(ids.length, 'reminder')} moved` : `Now ${to === null ? 'undated' : sayWhen(to, now, s)}`;
  act(label, (d, t, set) => ids.reduce((doc, id) => edit(doc, 'reminders', id, (r) => (r.place ? r : nudge(r, minutes, t, set)), t), d));
}

export function pauseReminder(ids: readonly string[], on?: boolean): void {
  const first = find(ids[0]);
  if (!first) return;
  const to = on ?? first.pausedAt === null;
  act(`${ids.length > 1 ? many(ids.length, 'reminder') : name(first)} ${to ? 'paused' : 'back on'}`, (d, t) =>
    ids.reduce((doc, id) => edit(doc, 'reminders', id, (r) => ((r.pausedAt !== null) === to ? r : togglePause(r, t)), t), d));
}

export function drop(where: 'reminders' | 'timers' | 'places' | 'categories', ids: readonly string[]): void {
  const row = (get().doc[where] as { id: string; title?: string; name?: string }[]).find((x) => x.id === ids[0]);
  if (!row) return;
  feel('warn');
  act(`${ids.length > 1 ? many(ids.length, 'thing') : name({ title: row.title ?? row.name ?? '' })} deleted`, (d, t) => ids.reduce((doc, id) => remove(doc, where, id, t), d));
}

/** From the list, or from an editor with changes in it: then the copy has them, and the first stays as it was. */
export function copyReminder(from: string | Reminder): void {
  const r = typeof from === 'string' ? find(from) : from;
  if (!r) return;
  const now = Date.now();
  open({ kind: 'reminder', isNew: true, draft: { ...r, ...stamp(now), completedAt: null, snoozedUntil: null, snoozes: 0, doneCount: 0, source: null, place: r.place ? { ...r.place, firedAt: null } : null } });
}

export async function shareItem(id: string): Promise<void> {
  const { s } = get();
  const r = find(id);
  const t = findTimer(id);
  const now = Date.now();
  const at = r ? fireTime(r) : null;
  const text = r ? [r.title, at === null ? '' : sayWhen(at, now, s), r.notes].filter(Boolean).join('\n') : t ? [t.title || 'Timer', sayTimer(t, s), t.notes].filter(Boolean).join('\n') : '';
  if (!text) return;
  const how = await shareText(text);
  if (how === 'copied') say('Copied. Paste it wherever you like.');
  if (how === 'failed') say("Couldn't share that.", { bad: true });
}

export function moveTo(ids: readonly string[], at: number | null): void {
  act(`${many(ids.length, 'reminder')} moved`, (d, t) => ids.reduce((doc, id) => edit(doc, 'reminders', id, (r) => (r.place ? r : setDue(r, at)), t), d));
}
export function patchMany(ids: readonly string[], label: string, patch: Partial<Reminder>): void {
  act(label, (d, t) => ids.reduce((doc, id) => edit(doc, 'reminders', id, (r) => ({ ...r, ...patch }), t), d));
}

/** Someone reached or left a place: everything waiting on that goes off now. */
export function arrived(events: readonly { placeId: string; trigger: 'arrive' | 'leave' }[]): void {
  commit(null, (d, t) => {
    let out = d;
    for (const e of events) {
      for (const r of d.reminders) {
        if (r.deletedAt || r.completedAt || r.pausedAt || r.place?.placeId !== e.placeId || r.place.trigger !== e.trigger || r.place.firedAt) continue;
        out = edit(out, 'reminders', r.id, (x) => crossed(x, t), t);
      }
    }
    return out;
  });
}

/** The check-up's practice alarm. Always the same one, so testing ten times doesn't leave ten behind. */
export const TEST = 'badgr-test';
export function clearTest(): void {
  commit(null, (d) => (d.reminders.some((r) => r.id === TEST && (r.completedAt || r.deletedAt)) ? { ...d, reminders: d.reminders.filter((r) => r.id !== TEST) } : d));
}

/* ------------------------------------------------------- lines from the AI */

const FRESH = 'badgr.fresh';
let fresh: Record<string, FreshLine> = (() => {
  try {
    const v: unknown = JSON.parse(kv.get(FRESH) ?? '{}');
    return typeof v === 'object' && v ? (v as Record<string, FreshLine>) : {};
  } catch {
    return {};
  }
})();
export const freshLines = (): Record<string, FreshLine> => fresh;
let onFresh: () => void = () => {};
export const whenFresh = (f: () => void): void => {
  onFresh = f;
};

export function forgetLines(): void {
  fresh = {};
  kv.del(FRESH);
}

async function askAi(id: string): Promise<void> {
  const r = find(id);
  const req = r && aiRequest(r, get().s);
  if (!r || !req) return;
  const stopIt = new AbortController();
  const slow = setTimeout(() => stopIt.abort(), 8_000);
  try {
    const res = await fetch(req.url, { method: 'POST', headers: req.headers, body: req.body, signal: stopIt.signal });
    const got = res.ok ? readAi(r, await res.json()) : null;
    if (!got) return;
    const alive = new Set(get().doc.reminders.filter((x) => !x.deletedAt && !x.completedAt).map((x) => x.id));
    fresh = { ...Object.fromEntries(Object.entries(fresh).filter(([k]) => alive.has(k))), [id]: got };
    kv.set(FRESH, JSON.stringify(fresh));
    onFresh();
  } catch {
    // The hand-written lines are already in place. Nothing to say.
  } finally {
    clearTimeout(slow);
  }
}

/* ---------------------------------------------------------------- timers */

const timer = (id: string, f: (t: Timer, now: number) => Timer): void => {
  commit(null, (d, now) => edit(d, 'timers', id, (t) => f(t, now), now));
};
export function playPause(id: string): void {
  timer(id, (t, now) => (t.run.startedAt !== null && !['finished', 'waiting'].includes(viewTimer(t, now).state) ? pause(t, now) : viewTimer(t, now).state === 'waiting' ? skip(t, now) : start(t, now)));
}
export const nextStep = (id: string): void => timer(id, skip);
export const moreTime = (id: string, minus = false): void => timer(id, (t, now) => addTime(t, (minus ? -1 : 1) * appRules(get().s).plusMs, now));
export const quiet = (id: string): void => timer(id, acknowledge);
export function rewind(id: string): void {
  const t = findTimer(id);
  if (t) act(`${t.title ? name(t) : 'Timer'} reset`, (d, now) => edit(d, 'timers', id, (x) => reset(x, now), now));
}
/** `from` is how it was when the editor opened. */
export function runNow(draft: Timer, from: Timer = draft): void {
  commit(`${draft.title || 'Timer'} started`, (d, now) => put(d, 'timers', start(rebase(from, draft, d.timers.find((t) => t.id === draft.id)), now), now));
}
export function copyTimer(from: string | Timer): void {
  const t = typeof from === 'string' ? findTimer(from) : from;
  if (t) open({ kind: 'timer', isNew: true, draft: { ...t, ...stamp(Date.now()), steps: t.steps.map((x) => ({ ...x, id: uid() })), run: { startedAt: null, bankedMs: 0, addedMs: 0, gate: null, ackAt: null } } });
}
