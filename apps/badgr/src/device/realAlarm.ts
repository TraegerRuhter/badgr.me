import type { Alert, Doc, FreshLine, Settings } from '@alarmed/core';

/** The phone's own alarm system. Filled in by the native module; without it the switch says so. */
export const hasRealAlarms = (): boolean => false;
export async function askRealAlarms(): Promise<boolean> {
  return false;
}
export async function armReal(_alerts: Alert[], _doc: Doc, _s: Settings, _fresh: Record<string, FreshLine>): Promise<void> {}
