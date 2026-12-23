/** The service worker is the only thing awake when badgr.me is closed, so it gets tested on its own. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SOURCE = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

async function worker(pages: { visibilityState: string; focus?: () => Promise<void>; postMessage?: (m: unknown) => void }[] = [], userAgent = 'Mozilla/5.0 (Linux; Android 16) Chrome/140', caches: object = {}, fetch: unknown = null, source = SOURCE) {
  const on: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; o: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const request = (result: unknown) => {
    const r = { result, onsuccess: null as null | (() => void), onerror: null };
    setTimeout(() => r.onsuccess?.(), 0);
    return r;
  };
  const self = {
    addEventListener: (n: string, f: (e: unknown) => void) => (on[n] = f),
    navigator: { userAgent },
    skipWaiting: async () => {},
    registration: { scope: 'https://x.test/', showNotification: async (title: string, o: Record<string, unknown>) => shown.push({ title, o }) },
    clients: { claim: async () => {}, matchAll: async () => pages, openWindow: async (u: string) => opened.push(u) },
  };
  const indexedDB = { open: () => request({ close: () => {}, transaction: () => ({ objectStore: () => ({ get: () => request(key) }) }) }) };
  new Function('self', 'indexedDB', 'caches', 'location', 'fetch', source)(self, indexedDB, caches, new URL('https://x.test/sw.js'), fetch);
  const fire = async (name: string, e: object) => {
    let done: Promise<unknown> = Promise.resolve();
    on[name]({ ...e, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  const get = (request: object) => {
    let answer: Promise<unknown> | undefined;
    on.fetch({ request, respondWith: (p: Promise<unknown>) => (answer = p) });
    return answer;
  };
  const seal = async (v: unknown) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(v))));
    return btoa(String.fromCharCode(...iv, ...ct));
  };
  return { fire, get, seal, shown, opened };
}
/** Like the real thing: asking all of them answers from the oldest. */
function shelves(start: Record<string, Record<string, string>>) {
  const all = new Map(Object.entries(start).map(([k, v]) => [k, new Map(Object.entries(v))]));
  const url = (r: string | { url: string }) => (typeof r === 'string' ? r : r.url);
  return {
    keys: async () => [...all.keys()],
    delete: async (k: string) => all.delete(k),
    match: async (r: string | { url: string }) => [...all.values()].find((c) => c.has(url(r)))?.get(url(r)),
    open: async (k: string) => {
      const c = all.get(k) ?? new Map<string, string>();
      all.set(k, c);
      return { match: async (r: string | { url: string }) => c.get(url(r)), put: async (u: string, v: string) => void c.set(u, v) };
    },
  };
}
const tap = { action: 'open', type: 'reminder', itemId: 'r1', due: 5, nag: 0, level: 0 };
const message = { at: 5, title: 'Call the vet 🦡', body: 'Now', tag: 'r1', silent: false, tap };

describe('the service worker', () => {
  it('opens a sealed alarm and shows it, with buttons', async () => {
    const w = await worker();
    const sealed = await w.seal(message);
    await w.fire('push', { data: { text: () => sealed } });
    expect(w.shown).toHaveLength(1);
    expect(w.shown[0]).toMatchObject({ title: 'Call the vet 🦡', o: { body: 'Now', tag: 'r1', renotify: true, silent: false, data: tap } });
    expect((w.shown[0].o.actions as { action: string }[]).map((a) => a.action)).toEqual(['done', 'snooze']);
  });
  it('says something is due even when it can’t read what', async () => {
    const w = await worker();
    await w.fire('push', { data: { text: () => 'rubbish' } });
    expect(w.shown[0].title).toBe('badgr.me');
    expect(w.shown[0].o.body).toMatch(/Something is due/);
  });
  it('stays out of the way while badgr.me is on screen, except where iPhones insist', async () => {
    const page = [{ visibilityState: 'visible' }];
    const a = await worker(page);
    await a.fire('push', { data: { text: () => 'x' } });
    expect(a.shown).toHaveLength(0);
    const b = await worker(page, 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) Safari');
    const sealed = await b.seal(message);
    await b.fire('push', { data: { text: () => sealed } });
    expect(b.shown[0].o).toMatchObject({ silent: true, renotify: false });
  });
  it('hands a press to the open page, or opens one that will know', async () => {
    const got: unknown[] = [];
    let focused = 0;
    const a = await worker([{ visibilityState: 'hidden', focus: async () => void focused++, postMessage: (m) => got.push(m) }]);
    const note = { close: () => {}, data: tap };
    await a.fire('notificationclick', { notification: note, action: 'done' });
    expect(got).toEqual([{ badgr: 'tap', tap: { ...tap, action: 'done' } }]);
    expect(focused).toBe(0);
    await a.fire('notificationclick', { notification: note, action: '' });
    expect(focused).toBe(1);
    const b = await worker();
    await b.fire('notificationclick', { notification: note, action: 'snooze' });
    expect(JSON.parse(new URL(b.opened[0], 'https://x.test/').searchParams.get('tap') as string)).toEqual({ ...tap, action: 'snooze' });
  });
  it('opens this version offline, not an older one still on the shelf', async () => {
    const root = 'https://x.test/';
    const c = shelves({ 'al-1': { [root]: 'alarmed' }, 'badgr-1': { [root]: 'older' }, 'badgr-2': { [root]: 'old' }, 'badgr-__VERSION__': { [root]: 'new' }, 'workbox-precache-v2-https://x.test/': {}, 'workbox-precache-v2-https://x.test/other/': {} });
    const w = await worker([], undefined, c, async () => { throw new Error('offline'); });
    expect(await w.get({ method: 'GET', mode: 'navigate', url: root })).toBe('new');
    await w.fire('activate', {});
    expect(await c.keys()).toEqual(['badgr-2', 'badgr-__VERSION__', 'workbox-precache-v2-https://x.test/other/']);
    expect(await w.get({ method: 'GET', mode: 'cors', url: root })).toBe('new');
    expect(w.get({ method: 'GET', mode: 'cors', url: `${root}api/hello` })).toBeUndefined();
    expect(w.get({ method: 'PUT', mode: 'cors', url: root })).toBeUndefined();
  });
  it('reuses only files that can’t have changed', async () => {
    const root = 'https://x.test/';
    const hashed = `_expo/static/js/web/index-${'a1'.repeat(16)}.js`;
    const c = shelves({ 'al-1': { [`${root}icon-192.png`]: 'their icon', [`${root}${hashed}`]: 'same' } });
    const asked: string[] = [];
    const src = SOURCE.replace('/*__FILES__*/', `'./','icon-192.png','${hashed}'`);
    const w = await worker([], undefined, c, async (u: string) => (asked.push(u), { ok: true }), src);
    await w.fire('install', {});
    expect(asked).toEqual([root, `${root}icon-192.png`]);
  });
});
