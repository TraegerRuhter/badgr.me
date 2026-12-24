/** The phone's own notifications: the alarms that ring when badgr.me is closed. */
import * as Notifications from 'expo-notifications';
import { IosAuthorizationStatus } from 'expo-notifications';
import { AppState, Linking } from 'react-native';
import {
  type Alert, type Doc, type FreshLine, type Settings, IOS_LIMIT, alertMelody, alertText, brief, createCoalescedRunner, phoneAlert, phoneSound, planAlerts, sayDuration, snoozeMinutes, words,
} from '@alarmed/core';
import { kv } from './disk';
import { armReal } from './realAlarm';

export type Permission = 'yes' | 'no' | 'ask' | 'never';
export interface Tap {
  action: 'open' | 'done' | 'snooze';
  type: Alert['type'];
  itemId: string;
  due: number;
  nag: number;
  level: number;
}

// While badgr.me is on screen it does its own ringing.
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const ours = typeof (n.request.content.data as { itemId?: unknown } | null)?.itemId === 'string';
    const quiet = ours && AppState.currentState === 'active';
    return { shouldShowBanner: !quiet, shouldShowList: true, shouldPlaySound: !quiet, shouldSetBadge: false };
  },
});

export async function permission(): Promise<Permission> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL ? 'yes' : p.canAskAgain ? 'ask' : 'no';
}
export async function askPermission(): Promise<Permission> {
  if ((await permission()) === 'ask') {
    await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
  }
  return permission();
}
export const openPhoneSettings = (): void => void Linking.openSettings();

const known = new Set<string>();
async function category(id: string, actions: Notifications.NotificationAction[]): Promise<string> {
  if (!known.has(id)) {
    await Notifications.setNotificationCategoryAsync(id, actions);
    known.add(id);
  }
  return id;
}
/** These open the app on purpose: an action that doesn't is lost if the phone had closed badgr.me. */
const opens = { opensAppToForeground: true };
async function categoryFor(a: Alert, doc: Doc, s: Settings): Promise<string | undefined> {
  if (a.type === 'timer') return a.kind === 'step' ? undefined : category('timer', [{ identifier: 'done', buttonTitle: 'Stop', options: opens }]);
  const r = doc.reminders.find((x) => x.id === a.itemId);
  if (!r) return undefined;
  const m = snoozeMinutes(r, s);
  return category(`rem-${m}`, [
    { identifier: 'done', buttonTitle: 'Done', options: opens },
    { identifier: 'snooze', buttonTitle: `${words(s).snooze === 'Snooze' ? 'Snooze' : 'Later'} ${sayDuration(m)}`, options: opens },
  ]);
}

async function content(a: Alert, doc: Doc, s: Settings, fresh: Record<string, FreshLine>, rung = false): Promise<Notifications.NotificationContentInput> {
  const text = brief(alertText(a, doc, s, fresh));
  const how = phoneAlert(a, s);
  const tune = alertMelody(a, doc, s);
  return {
    title: text.title,
    body: text.body || undefined,
    sound: tune && !rung ? phoneSound(tune, s) : false,
    categoryIdentifier: await categoryFor(a, doc, s),
    threadIdentifier: how.thread,
    interruptionLevel: how.level,
    data: { itemId: a.itemId, type: a.type, due: a.due, nag: a.nag, level: a.level },
  };
}

const SIGNED = 'badgr.armed';
let want: { doc: Doc; s: Settings; fresh: Record<string, FreshLine> } | null = null;
let until: number | null = null;

/**
 * Make what the phone holds match the plan, touching only what's different. Clearing it all and
 * starting over, as the old app did, left a moment with no alarms set, on every edit.
 */
const run = createCoalescedRunner(async () => {
  if (!want) return;
  const { doc, s, fresh } = want;
  const plan = planAlerts(doc, s, Date.now(), IOS_LIMIT);
  until = plan.until;
  // Alarms have a permission of their own. Without this one they still ring, and still have to be cleared.
  const real = await armReal(plan.alerts.filter((a) => phoneAlert(a, s).real), doc, s, fresh);
  if ((await permission()) !== 'yes') return;

  let signed: Record<string, string> = {};
  try {
    signed = JSON.parse(kv.get(SIGNED) ?? '{}') as Record<string, string>;
  } catch {
    /* start clean */
  }
  const rows = await Promise.all(plan.alerts.map(async (a) => ({ a, content: await content(a, doc, s, fresh, real.has(a.key)) })));
  const next = Object.fromEntries(rows.map(({ a, content: c }) => [a.key, JSON.stringify(c)]));
  const held = new Set((await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier));
  for (const id of held) if (next[id] === undefined || next[id] !== signed[id]) await Notifications.cancelScheduledNotificationAsync(id);
  for (const { a, content: c } of rows) {
    if (held.has(a.key) && signed[a.key] === next[a.key]) continue;
    if (a.at <= Date.now()) continue;
    try {
      await Notifications.scheduleNotificationAsync({ identifier: a.key, content: c, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.at } });
    } catch {
      delete next[a.key];
      until = Math.min(until ?? Infinity, a.at);
    }
  }
  kv.set(SIGNED, JSON.stringify(next));
});

/** Gives back when the phone runs out, if it does. */
export async function armPhone(doc: Doc, s: Settings, fresh: Record<string, FreshLine>): Promise<number | null> {
  want = { doc, s, fresh };
  await run();
  return until;
}
export async function heldByPhone(): Promise<number | null> {
  return (await Notifications.getAllScheduledNotificationsAsync()).length;
}

/** Something went off while badgr.me was in the background and no alarm could be set ahead: a place. */
export async function showNow(a: Alert, _text: { title: string; body: string }, s: Settings): Promise<void> {
  if (AppState.currentState === 'active' || a.kind !== 'place' || !want || (await permission()) !== 'yes') return;
  await Notifications.scheduleNotificationAsync({ identifier: a.key, content: await content(a, want.doc, s, want.fresh), trigger: null });
}

/** Clear away the ones that no longer say anything true. iOS keeps every nag until someone does. */
export async function sweep(stands: (t: Tap) => boolean): Promise<void> {
  for (const n of await Notifications.getPresentedNotificationsAsync()) {
    const t = n.request.content.data as Partial<Tap> | null;
    if (typeof t?.itemId === 'string' && !stands(t as Tap)) await Notifications.dismissNotificationAsync(n.request.identifier);
  }
}

export async function setBadge(n: number): Promise<void> {
  await Notifications.setBadgeCountAsync(n).catch(() => false);
}

const HANDLED = 'badgr.tapped';
export function onAlertTap(f: (t: Tap) => void): void {
  const take = (r: Notifications.NotificationResponse | null) => {
    if (!r) return;
    const id = `${r.notification.request.identifier}@${r.actionIdentifier}@${r.notification.date}`;
    // iOS keeps handing over the last press, even days later, on every launch.
    if (kv.get(HANDLED) === id) return;
    kv.set(HANDLED, id);
    const d = r.notification.request.content.data as Partial<Tap> | null;
    if (typeof d?.itemId !== 'string') return;
    const action = r.actionIdentifier === 'done' || r.actionIdentifier === 'snooze' ? r.actionIdentifier : 'open';
    f({ action, type: d.type ?? 'reminder', itemId: d.itemId, due: d.due ?? Date.now(), nag: d.nag ?? 0, level: d.level ?? 0 });
  };
  Notifications.addNotificationResponseReceivedListener(take);
  take(Notifications.getLastNotificationResponse());
}
export const armOverdue = (_now: number): boolean => false;
export const pushState = async (): Promise<'on' | 'off' | 'install' | 'unsupported' | 'noserver'> => 'unsupported';
