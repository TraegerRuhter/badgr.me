import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Orientation from 'expo-screen-orientation';
import { orientation, type Settings } from '@alarmed/core';

let awake = false;
export async function keepAwake(on: boolean): Promise<void> {
  if (on === awake) return;
  awake = on;
  await (on ? activateKeepAwakeAsync('timers') : deactivateKeepAwake('timers')).catch(() => {
    awake = !on;
  });
}
export async function applyOrientation(s: Settings): Promise<void> {
  const lock = { any: Orientation.OrientationLock.DEFAULT, portrait: Orientation.OrientationLock.PORTRAIT_UP, landscape: Orientation.OrientationLock.LANDSCAPE }[orientation(s)];
  await Orientation.lockAsync(lock).catch(() => {});
}
