/**
 * Watches the clock. When something is due it rings here if the app is open, and in every case the
 * phone (or the push server) already holds the same alarms, worked out by the same engine.
 */
import { AppState } from 'react-native';
import {
  type Alert, type Doc, type Place, type Where, DAY, MIN, alertMelody, alertText, alertsBetween, backupDue, badgeCount, crossings, isAuto, isLive, isWaiting, nextAlert, ringOrder,
  ringRules, soundPlan, splitMissed, stayAwake, stillStands, ticking, watchedPlaces,
} from '@alarmed/core';
import { readClock } from '../device/locale';
import { onReach } from '../device/page';
import { applyOrientation, keepAwake } from '../device/screen';
import { feel } from '../device/feel';
import { kv } from '../device/disk';
import { kept } from '../device/kept';
import { claim } from '../device/tabs';
import { armOverdue, armPhone, onAlertTap, setBadge, showNow, sweep, type Tap } from '../device/notify';
import { askRealAlarms, hasRealAlarms, hushPhone, phoneRings } from '../device/realAlarm';
import { play, stop, tick } from '../device/sound';
import { onPosition, stillHere, watchRegions } from '../device/position';
import { backUp, lastBackupAt } from './backups';
import { onMay, watchMay } from './may';
import { beat, onTick } from './clock';
import { arrived, clearTest, done, freshLines, quiet, snooze, whenFresh } from './do';
import { clearTheWay, edit, getUi, goTab, open, say, setUi } from './ui';
import { flush, get, housekeeping, setting, subscribe } from './store';

const SEEN = 'badgr.seen';
const WHERE = 'badgr.where';

let seen = Math.min(Date.now(), Number(kv.get(SEEN)) || Date.now());
let seenSaved = 0;
/** When the next thing happens. Nothing has to be worked out before then. */
let nextAt = 0;
let lastMinute = 0;
let started = false;

function findNext(): void {
  const { doc, s } = get();
  let best = Infinity;
  for (const item of [...doc.reminders, ...doc.timers]) {
    if (!isLive(item)) continue;
    const a = nextAlert(item, s, seen);
    if (a && a.at < best) best = a.at;
  }
  nextAt = best;
}

/** Full screen, or just a message? Only what needs an answer takes over the screen. */
function takesOver(a: Alert, doc: Doc): boolean {
  if (a.hushed || a.kind === 'heads' || a.kind === 'step' || a.kind === 'refill') return false;
  const r = doc.reminders.find((x) => x.id === a.itemId);
  return !(r && isAuto(r));
}

async function ring(alerts: Alert[]): Promise<void> {
  const { doc, s } = get();
  const now = Date.now();
  const big = alerts.filter((a) => takesOver(a, doc) && isWaiting(a, doc, now));
  if (big.length) {
    const keep = getUi().ringing.filter((a) => !big.some((b) => b.itemId === a.itemId));
    setUi({ ringing: [...keep, ...big] });
    feel('ring');
  }
  for (const a of alerts) {
    if (big.includes(a)) continue;
    const text = alertText(a, doc, s, freshLines());
    say(`${text.title}. ${text.body}`, { ms: 10_000, action: a.type === 'app' ? undefined : { label: 'Open', run: () => lookAt(a) } });
  }
  const order = ringOrder(alerts, doc, s);
  // Two alarms at once is no louder, only worse.
  const tune = order.some((a) => phoneRings(a.key)) ? undefined : order.map((a) => alertMelody(a, doc, s)).find((m) => m !== null);
  if (await claim(`ring-${order[0].key}`)) {
    if (tune) {
      const heard = await play(tune, soundPlan(s));
      setUi({});
      if (!heard && soundPlan(s).volume > 0) silent = tune;
    }
    for (const a of order) void showNow(a, alertText(a, doc, s, freshLines()), s);
  }
}

/** A melody the browser wouldn't play yet. The first touch lets it. */
let silent: string | null = null;
export const heldSound = (): boolean => silent !== null;
export function letItSound(): void {
  const id = silent;
  silent = null;
  if (id && getUi().ringing.length) void play(id, soundPlan(get().s));
  setUi({});
}

function look(): void {
  const now = Date.now();
  if (now < seen) {
    // The clock went backwards. Start again from here rather than go deaf until it catches up.
    seen = now;
    findNext();
  }
  if (now >= nextAt) {
    const { doc, s } = get();
    const from = Math.max(seen, now - 60 * DAY);
    const { ring: loud, missed } = splitMissed(alertsBetween(doc, s, from, now), now, s);
    seen = now;
    if (missed.length) setUi({ missed: [...getUi().missed.filter((a) => !missed.some((b) => b.itemId === a.itemId)), ...ringOrder(missed, doc, s)] });
    if (loud.length) void ring(loud);
    housekeeping(now);
    findNext();
    beat();
    // Each one that rings frees a place on the phone. With badgr.me open for days, nothing else would fill it.
    if (now - armedAt > 5 * MIN) arm();
  }
  seen = now;
  if (now - seenSaved > 5_000) saveSeen();
  if (Math.floor(now / MIN) !== lastMinute) {
    lastMinute = Math.floor(now / MIN);
    everyMinute(now);
  }
  const { doc, s } = get();
  if (ticking(doc, s, now)) void tick(s['sound.volume'] * 0.5);
}
function saveSeen(): void {
  seenSaved = Date.now();
  kv.set(SEEN, String(seen));
}

function everyMinute(now: number): void {
  housekeeping(now);
  clearTest();
  if (armOverdue(now)) arm(0);
  // A crossing that came too soon to believe is looked at again. Nobody will say it twice.
  const here = stillHere();
  if (here) moved(here, watchedPlaces(get().doc, get().s, null, Infinity));
  void setBadge(badgeCount(get().doc, get().s, now));
  if (backupDue(lastBackupAt(), now, get().s)) void claim('backup', 60_000).then((mine) => mine && backUp(true));
}

let armTimer: ReturnType<typeof setTimeout> | null = null;
let armedAt = 0;
let runsOut: number | null = null;
/** The first moment the phone has nothing for, because it holds only so many. */
export const phoneRunsOut = (): number | null => runsOut;
/** Hand the next alarms to the phone. Waits for a pause, so ten quick changes are one hand-over. */
export function arm(wait = 350): void {
  if (armTimer) clearTimeout(armTimer);
  armTimer = setTimeout(() => void handOver(), wait);
}
async function handOver(): Promise<void> {
  if (armTimer) clearTimeout(armTimer);
  armTimer = null;
  armedAt = Date.now();
  const { doc, s } = get();
  void sweep((t) => stillStands(t, get().doc, Date.now())).catch(() => {});
  runsOut = await armPhone(doc, s, freshLines()).catch(() => runsOut);
  const watched = watchedPlaces(doc, s, null);
  forget(watchedPlaces(doc, s, null, Infinity));
  await watchRegions(watched, s).catch(() => {});
}

function lookAt(a: Pick<Alert, 'itemId' | 'type'>): void {
  const { doc, s } = get();
  setUi({ ringing: getUi().ringing.filter((x) => x.itemId !== a.itemId) });
  clearTheWay();
  goTab(a.type === 'timer' ? 'timers' : 'reminders');
  const r = doc.reminders.find((x) => x.id === a.itemId);
  if (r && r.notes.trim() && ringRules(s).openNotes) open({ kind: 'notes', id: r.id, of: 'reminders' });
  else if (r) edit(r.id);
}

/** A press on a notification, from the phone or from the page's own. */
function tapped(t: Tap): void {
  if (t.type === 'app') return;
  const r = get().doc.reminders.find((x) => x.id === t.itemId);
  if (t.action !== 'open') {
    // It may have been lying there since yesterday. What it was about is done with, and the next one isn't its business.
    if (!stillStands(t, get().doc, Date.now())) return say('That one was already seen to.');
    hushPhone();
    if (t.action === 'snooze') return r ? snooze([r.id]) : undefined;
    return r ? done([r.id]) : quiet(t.itemId);
  }
  if (r && r.notes.trim() && ringRules(get().s).openNotes) {
    clearTheWay();
    return open({ kind: 'notes', id: r.id, of: 'reminders' });
  }
  const a: Alert = { key: `${t.itemId}|tap`, at: Date.now(), kind: t.type === 'timer' ? 'timer' : 'main', type: t.type, itemId: t.itemId, nag: t.nag, level: t.level, round: 0, due: t.due, hushed: false };
  if (isWaiting(a, get().doc, Date.now())) setUi({ ringing: [a, ...getUi().ringing.filter((x) => x.itemId !== a.itemId)] });
  else lookAt(a);
}

/** Which side of a place you were on goes stale while nobody is waiting on it. Kept, it would take being home for getting home. */
function forget(waiting: readonly Place[]): void {
  const where: Where = kept(WHERE);
  const left = Object.fromEntries(Object.entries(where).filter(([id]) => waiting.some((p) => p.id === id)));
  if (Object.keys(left).length < Object.keys(where).length) kv.set(WHERE, JSON.stringify(left));
}

/** Where you are has changed, or been found out. Works out what that means and rings what was waiting for it. */
function moved(here: { lat: number; lng: number; accuracy: number }, places: Place[], once = false): void {
  const now = Date.now();
  // When it can't be read, it's learned again.
  const where: Where = kept(WHERE);
  const got = crossings(where, places, here, now, get().s, once);
  kv.set(WHERE, JSON.stringify({ ...where, ...got.where }));
  if (!got.events.length) return;
  arrived(got.events);
  // Just before now, so the alarm it set off counts as due rather than already past.
  seen = Math.min(seen, now - 1);
  nextAt = 0;
  look();
  arm(0);
}
/** iOS says only "inside" or "outside". Said again as a position, so one set of rules decides what counts. */
export function crossedRegion(placeId: string, inside: boolean): void {
  const p = get().doc.places.find((x) => x.id === placeId);
  if (p) moved({ lat: inside ? p.lat : p.lat > 0 ? p.lat - 5 : p.lat + 5, lng: p.lng, accuracy: 0 }, [p], true);
}

/** The switch only stays on if the phone agrees. */
async function wantRealAlarms(): Promise<void> {
  if (await askRealAlarms()) return arm(0);
  setting('alerts.real', false);
  say(hasRealAlarms() ? 'Your phone said no. Allow alarms for badgr.me in its Settings.' : 'That needs iOS 26 or newer.', { bad: true });
}

export function startWatching(): void {
  if (started) return;
  started = true;
  findNext();
  look();
  onTick(look);
  whenFresh(() => arm(0));
  onAlertTap(tapped);
  watchMay();
  // Whatever was waiting for a yes can go to the phone now.
  onMay((may) => may === 'yes' && arm(0));

  let last = get();
  subscribe(() => {
    const cur = get();
    if (cur.doc === last.doc) return;
    const looks = cur.s !== last.s;
    if (cur.s['alerts.real'] && !last.s['alerts.real']) void wantRealAlarms();
    last = cur;
    findNext();
    arm();
    const now = Date.now();
    const left = getUi().ringing.filter((a) => isWaiting(a, cur.doc, now));
    if (left.length !== getUi().ringing.length) {
      setUi({ ringing: left });
      if (!left.length) {
        silent = null;
        stop();
        hushPhone();
      }
    }
    void setBadge(badgeCount(cur.doc, cur.s, now));
    void keepAwake(stayAwake(cur.doc, cur.s, now));
    if (looks) void applyOrientation(cur.s);
  });
  const { doc, s } = get();
  void keepAwake(stayAwake(doc, s, Date.now()));
  void applyOrientation(s);
  void setBadge(badgeCount(doc, s, Date.now()));
  arm(0);

  // What was added while out of reach hasn't been handed to anyone who could ring it.
  onReach(() => void handOver());
  onPosition((here) => moved(here, watchedPlaces(get().doc, get().s, null, Infinity)));

  AppState.addEventListener('change', (to) => {
    if (to === 'active') {
      readClock();
      look();
      beat();
      arm(0);
    } else {
      flush();
      saveSeen();
      // Added, and straight back in the pocket. If that one isn't handed over now, nothing will ring it.
      if (armTimer) void handOver();
    }
  });
}

/** Stop the noise and put the big screen away, without answering it. */
export function notNow(itemId?: string): void {
  stop();
  hushPhone();
  silent = null;
  const left = itemId ? getUi().ringing.filter((a) => a.itemId !== itemId) : [];
  setUi({ ringing: left });
}
