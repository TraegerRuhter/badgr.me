import { setDevice24h } from '@alarmed/core';
import { getCalendars, getLocales } from 'expo-localization';

const here = getLocales()[0];
export const usesMiles = here?.measurementSystem ? here.measurementSystem !== 'metric' : /^(US|LR|MM|GB)$/.test(here?.regionCode ?? 'US');

/** The phone's own 24-hour switch, which can be flipped while badgr.me is open. In a browser the language decides. */
export function readClock(): void {
  if (process.env.EXPO_OS !== 'web') setDevice24h(getCalendars()[0]?.uses24hourClock ?? null);
}
