/** Notifications in the browser: shown by the page when it's open, pushed by the home server when it isn't. */
import { type Alert, type Doc, type FreshLine, type Settings, brief, snoozeMinutes, sayDuration } from '@alarmed/core';
import { armPush, pushOverdue, pushStatus } from './push.web';

export type Permission = 'yes' | 'no' | 'ask' | 'never';
export interface Tap {
  action: 'open' | 'done' | 'snooze';
  type: Alert['type'];
  itemId: string;
  due: number;
  nag: number;
  level: number;
}

export async function permission(): Promise<Permission> {
  if (!('Notification' in window)) return 'never';
  return Notification.permission === 'granted' ? 'yes' : Notification.permission === 'denied' ? 'no' : 'ask';
}
export async function askPermission(): Promise<Permission> {
  if ((await permission()) === 'ask') await Notification.requestPermission();
  return permission();
}
export const openPhoneSettings = (): void => {};

let pushed = false;
let latest: Doc | null = null;
export async function armPhone(doc: Doc, s: Settings, fresh: Record<string, FreshLine>): Promise<number | null> {
  latest = doc;
  pushed = await armPush(doc, s, fresh);
  return null;
}
export const heldByPhone = async (): Promise<number | null> => null;

/** Clear away the ones that no longer say anything true. */
export async function sweep(stands: (t: Tap) => boolean): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration();
  for (const n of (await reg?.getNotifications?.()) ?? []) {
    const t = n.data as Tap | null;
    if (typeof t?.itemId === 'string' && !stands(t)) n.close();
  }
}

export async function showNow(a: Alert, words: { title: string; body: string }, s: Settings): Promise<void> {
  // If the server is pushing this one, a second copy from here would be nagging of the wrong kind.
  if (pushed || document.visibilityState === 'visible' || (await permission()) !== 'yes') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return;
  const r = latest?.reminders.find((x) => x.id === a.itemId);
  const data: Tap = { action: 'open', type: a.type, itemId: a.itemId, due: a.due, nag: a.nag, level: a.level };
  const text = brief(words);
  await reg.showNotification(text.title, {
    body: text.body,
    tag: a.itemId || 'badgr',
    renotify: true,
    silent: a.hushed || undefined,
    icon: './icon-192.png',
    badge: './badge.png',
    data,
    actions: r ? [{ action: 'done', title: 'Done' }, { action: 'snooze', title: `Snooze ${sayDuration(snoozeMinutes(r, s))}` }] : [{ action: 'done', title: 'Stop' }],
  } as NotificationOptions);
}

export async function setBadge(n: number): Promise<void> {
  document.title = n ? `(${n}) badgr.me` : 'badgr.me';
  try {
    await (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.());
  } catch {
    /* not installed */
  }
}

export function onAlertTap(f: (t: Tap) => void): void {
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent<{ badgr?: string; tap?: Tap }>) => {
    if (e.data?.badgr === 'tap' && e.data.tap) f(e.data.tap);
  });
  // Opened by a notification while no page was there: the press comes along in the address.
  const from = new URLSearchParams(location.search).get('tap');
  if (!from) return;
  history.replaceState(null, '', location.pathname + location.hash);
  try {
    f(JSON.parse(from) as Tap);
  } catch {
    /* not one of ours */
  }
}
export const pushState = pushStatus;
/** The server didn't take them last time, and it's time to ask again. */
export const armOverdue = pushOverdue;
