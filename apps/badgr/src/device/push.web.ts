/** Hands the next alarms to the home server, sealed, so they ring with badgr.me shut. */
import { alertMelody, alertText, homeServer, planAlerts, wantsPush, type Doc, type FreshLine, type Settings } from '@alarmed/core';
import { get } from '../state/store';
import { hello } from './home';
import { pageUrl } from './page';

export type PushStatus = 'on' | 'off' | 'install' | 'unsupported' | 'noserver';

const DB = 'badgr-push';
/** The same little store the service worker opens to find the key. */
function shelf<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', mode);
      const q = f(tx.objectStore('kv'));
      tx.oncomplete = () => {
        r.result.close();
        ok(q.result);
      };
      tx.onerror = tx.onabort = () => {
        r.result.close();
        no(tx.error);
      };
    };
  });
}
let sealing: Promise<CryptoKey> | null = null;
const sealKey = (): Promise<CryptoKey> =>
  (sealing ??= (async () => {
    const have = await shelf<CryptoKey | undefined>('readonly', (s) => s.get('key'));
    if (have) return have;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await shelf('readwrite', (s) => s.put(key, 'key'));
    return key;
  })().catch((e) => {
    sealing = null;
    throw e;
  }));
const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
async function seal(value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealKey(), new TextEncoder().encode(JSON.stringify(value))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return b64(out);
}

const isApple = (): boolean => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

let status: PushStatus = 'noserver';
let last = '';
let serverKey: string | null | undefined;

async function subscription(s: Settings): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    status = isApple() && !installed() ? 'install' : 'unsupported';
    return null;
  }
  if (Notification.permission !== 'granted') {
    status = 'noserver';
    return null;
  }
  if (serverKey === undefined || serverKey === null) serverKey = (await hello(s))?.push ?? null;
  if (!serverKey) {
    status = 'noserver';
    return null;
  }
  const reg = await navigator.serviceWorker.ready;
  const want = Uint8Array.from(atob(serverKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  let sub = await reg.pushManager.getSubscription();
  const theirs = sub?.options.applicationServerKey;
  // Another server's subscription is no use to this one.
  if (sub && theirs && b64(new Uint8Array(theirs)) !== b64(want)) {
    await sub.unsubscribe();
    sub = null;
  }
  return sub ?? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
}

/** True when the server has them, so the page needn't notify as well. */
export async function armPush(doc: Doc, s: Settings, fresh: Record<string, FreshLine>): Promise<boolean> {
  const home = homeServer(s, pageUrl());
  try {
    if (!wantsPush(s) || !home) {
      status = 'noserver';
      if (last && home) await leave(home);
      return false;
    }
    const sub = await subscription(s);
    if (!sub) return false;
    const { alerts } = planAlerts(doc, { ...s, 'alerts.slots': 300, 'alerts.refill': false }, Date.now(), 300);
    const plain = alerts.map((a) => {
      const text = alertText(a, doc, s, fresh);
      return { at: a.at, title: text.title, body: text.body, tag: a.itemId || 'badgr', silent: a.hushed || alertMelody(a, doc, s) === null, tap: { action: 'open', type: a.type, itemId: a.itemId, due: a.due, nag: a.nag, level: a.level } };
    });
    const sign = JSON.stringify([sub.endpoint, home.url, plain]);
    if (sign === last) return true;
    const body = JSON.stringify({ sub: sub.toJSON(), alarms: await Promise.all(plain.map(async (p) => ({ at: p.at, data: await seal(p) }))) });
    const r = await fetch(`${home.url}/push`, { method: 'PUT', headers: { ...home.headers, 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(String(r.status));
    last = sign;
    status = 'on';
    return true;
  } catch {
    last = '';
    serverKey = undefined;
    status = 'noserver';
    return false;
  }
}
async function leave(home: { url: string; headers: Record<string, string> }): Promise<void> {
  last = '';
  const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
  if (sub) await fetch(`${home.url}/push`, { method: 'DELETE', headers: { ...home.headers, 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
}
export const pushStatus = async (): Promise<PushStatus> => {
  if (!('PushManager' in window)) return isApple() && !installed() ? 'install' : 'unsupported';
  return wantsPush(get().s) ? status : 'off';
};
