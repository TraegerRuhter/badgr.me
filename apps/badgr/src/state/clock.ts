/** One clock for the whole app. Screens ask for the time to the nearest step, and redraw only when that changes. */
import { useSyncExternalStore } from 'react';
import { MIN, appRules } from '@alarmed/core';
import { get, subscribe as onStore } from './store';

const listeners = new Set<() => void>();
let now = Date.now();
/** The last moment something rang. Rows must not wait for the next whole minute to turn late. */
let beatAt = now;
let timer: ReturnType<typeof setInterval> | null = null;
let every = 0;

function tick(): void {
  now = Date.now();
  // A phone whose clock was set back: don't hold everything at a time that hasn't come yet.
  if (beatAt > now) beatAt = now;
  listeners.forEach((f) => f());
}
function wind(): void {
  const ms = appRules(get().s).tickMs;
  if (ms === every) return;
  if (timer) clearInterval(timer);
  every = ms;
  timer = setInterval(tick, ms);
}
wind();
onStore(wind);

export const onTick = (f: () => void): (() => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
export function beat(): void {
  now = Date.now();
  beatAt = now;
  listeners.forEach((f) => f());
}
/** Something just changed on screen: show it against the real time, not the last whole minute. */
export function useNow(step = MIN): number {
  const read = () => Math.max(beatAt, Math.floor(now / step) * step);
  return useSyncExternalStore(onTick, read, read);
}
onStore(() => {
  now = Date.now();
  beatAt = now;
});
