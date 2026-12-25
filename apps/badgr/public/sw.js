/* badgr.me's service worker: opens without a network, and rings when no page is open.
   FILES and VERSION are filled in by scripts/build-web.mjs. */
const VERSION = '__VERSION__';
const FILES = [/*__FILES__*/];
const NOW = `badgr-${VERSION}`;
/** Ours first. Asking every cache at once answers from the oldest, which may be last month's app. */
const kept = async (what, o) => (await (await caches.open(NOW)).match(what, o)) ?? caches.match(what, o);
/** Left behind by the two apps this one replaced. */
const theirs = (k) => k.startsWith('al-') || (k.startsWith('workbox-') && k.endsWith(self.registration.scope));

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(NOW).then(async (c) => {
      // Files with a hash in their name never change, so copy what the last version already has.
      await Promise.all(FILES.map(async (f) => {
        const url = new URL(f, self.registration.scope).href;
        const have = /[.-][0-9a-f]{32}\.\w+$/.test(f) ? await caches.match(url) : null;
        if (have) return c.put(url, have);
        const r = await fetch(url, { cache: 'reload' });
        if (!r.ok) throw new Error(`${f} ${r.status}`);
        return c.put(url, r);
      }));
      await self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Keep one version back: a page that's still open may yet ask for a piece of itself.
    const all = await caches.keys();
    const old = all.filter((k) => k.startsWith('badgr-') && k !== NOW);
    await Promise.all([...old.slice(0, -1), ...all.filter(theirs)].map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname) || url.pathname.startsWith(`${scope.pathname}api/`)) return;
  if (e.request.mode === 'navigate') {
    // The newest page if the network answers quickly, otherwise the one we kept.
    e.respondWith((async () => {
      const shell = await kept(scope.href);
      const live = fetch(e.request).then((r) => (r.ok ? r : Promise.reject(new Error(String(r.status)))));
      if (!shell) return live;
      return Promise.race([live.catch(() => shell), new Promise((ok) => setTimeout(() => ok(shell), 2500))]);
    })());
    return;
  }
  e.respondWith(kept(e.request, { ignoreSearch: true }).then((hit) => hit ?? fetch(e.request)));
});

/* ------------------------------------------------------------ ringing */

function key() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('badgr-push', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const q = r.result.transaction('kv').objectStore('kv').get('key');
      q.onsuccess = () => { r.result.close(); ok(q.result); };
      q.onerror = () => { r.result.close(); no(q.error); };
    };
  });
}
async function unseal(text) {
  const b = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, await key(), b.subarray(12));
  return JSON.parse(new TextDecoder().decode(plain));
}

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let m;
    try {
      m = await unseal(e.data.text());
    } catch {
      // Something is due and we can't say what. Say that much: silence would be worse.
      m = { title: 'badgr.me', body: 'Something is due. Open badgr.me to see what.', tag: 'badgr', silent: false, tap: null };
    }
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // It's on screen and already ringing. iPhones insist on a notification anyway, so there it's a quiet one.
    const watching = pages.some((p) => p.visibilityState === 'visible');
    const ua = self.navigator.userAgent;
    // Chrome on a Mac calls itself Safari as well.
    if (watching && !(/iP(hone|ad|od)/.test(ua) || (/Macintosh.*Safari/.test(ua) && !/Chrom|Edg|OPR|Firefox/.test(ua)))) return;
    await self.registration.showNotification(m.title, {
      body: m.body,
      tag: m.tag,
      renotify: !m.silent && !watching,
      silent: m.silent || watching,
      icon: './icon-192.png',
      badge: './badge.png',
      data: m.tap,
      timestamp: m.at,
      actions: m.tap && m.tap.type === 'reminder' ? [{ action: 'done', title: 'Done' }, { action: 'snooze', title: 'Snooze' }] : [],
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const tap = e.notification.data && { ...e.notification.data, action: e.action || 'open' };
  e.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const page = pages.find((p) => p.visibilityState === 'visible') ?? pages[0];
    if (page) {
      if (tap) page.postMessage({ badgr: 'tap', tap });
      if (!e.action) await page.focus().catch(() => {});
      return;
    }
    await self.clients.openWindow(tap ? `./?tap=${encodeURIComponent(JSON.stringify(tap))}` : './');
  })());
});
