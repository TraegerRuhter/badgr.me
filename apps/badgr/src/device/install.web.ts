/** The service worker, and hearing about new versions. */
let ready: (() => void) | null = null;
export const onNewVersion = (f: () => void): void => {
  ready = f;
};
export async function install(): Promise<void> {
  if (!('serviceWorker' in navigator) || !/^https:$|^http:$/.test(location.protocol)) return;
  const had = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => had && ready?.());
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void reg.update().catch(() => {}));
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
