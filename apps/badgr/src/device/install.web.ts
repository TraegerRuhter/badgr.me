/** The service worker, and hearing about new versions. */
let ready: (() => void) | null = null;
export const onNewVersion = (f: () => void): void => {
  ready = f;
};
/** The worker also changes when only it is new, or when Alarmed's hands over to ours. Neither needs a reload. */
async function outOfDate(): Promise<boolean> {
  const mine = document.querySelector('script[src*="/_expo/"]')?.getAttribute('src');
  try {
    return !mine || !(await (await fetch('./', { cache: 'no-cache' })).text()).includes(`"${mine}"`);
  } catch {
    return false;
  }
}
export async function install(): Promise<void> {
  if (!('serviceWorker' in navigator) || !/^https:$|^http:$/.test(location.protocol)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => void outOfDate().then((old) => old && ready?.()));
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    // Some privacy tools let a page ask for a worker and quietly hand it nothing.
    if (reg as ServiceWorkerRegistration | undefined) document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void reg.update().catch(() => {}));
  } catch {
    // http on another machine, or a private window. Everything but offline and push still works.
  }
}
export const reload = (): void => location.reload();
/** "New reminder" from the icon's own menu. */
export function askedFor(): string | null {
  const q = new URLSearchParams(location.search).get('new');
  if (q) history.replaceState(null, '', location.pathname + location.hash);
  return q;
}
