import { orientation, type Settings } from '@alarmed/core';

let want = false;
let lock: WakeLockSentinel | null = null;
async function apply(): Promise<void> {
  try {
    if (want && !lock && document.visibilityState === 'visible') {
      lock = (await navigator.wakeLock?.request('screen')) ?? null;
      lock?.addEventListener('release', () => (lock = null));
    } else if (!want && lock) {
      await lock.release();
      lock = null;
    }
  } catch {
    lock = null;
  }
}
// The browser lets go whenever the page is hidden.
document.addEventListener('visibilitychange', () => void apply());

export async function keepAwake(on: boolean): Promise<void> {
  want = on;
  await apply();
}
export async function applyOrientation(s: Settings): Promise<void> {
  const o = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
  const to = orientation(s);
  try {
    if (to === 'any') o?.unlock?.();
    else await o?.lock?.(to);
  } catch {
    // Only installed apps on some phones may do this. Settings says so.
  }
}
