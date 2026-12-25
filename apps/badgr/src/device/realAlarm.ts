/** The phone's own alarm system (AlarmKit, iOS 26 and later): rings with the ringer off and through Focus. */
import { requireOptionalNativeModule } from 'expo';
import { alertMelody, alertText, brief, phoneSound, type Alert, type Doc, type FreshLine, type Settings } from '@alarmed/core';

interface Native {
  state(): 'yes' | 'no' | 'ask' | 'never';
  ask(): Promise<'yes' | 'no' | 'ask' | 'never'>;
  hush(): void;
  holding(): { count: number; trouble: string };
  arm(alarms: { key: string; at: number; title: string; sound: string | null }[]): Promise<string[]>;
}
const native = requireOptionalNativeModule<Native>('RealAlarm');

export const hasRealAlarms = (): boolean => native !== null && native.state() !== 'never';
/** Asked, and the answer is no. */
export const realAlarmsBlocked = (): boolean => native !== null && native.state() === 'no';
export const askRealAlarms = async (): Promise<boolean> => (native ? (await native.ask()) === 'yes' : false);

/** What the phone says it has, and why it turned one down, if it did. */
export const realAlarms = (): { count: number; trouble: string } => native?.holding() ?? { count: 0, trouble: '' };

let held: ReadonlySet<string> = new Set();
/** The phone is making the noise for this one, whether or not badgr.me is open. */
export const phoneRings = (key: string): boolean => held.has(key);
/** Answered in here, so the phone can stop too. */
export function hushPhone(): void {
  try {
    native?.hush();
  } catch {
    // It stops by itself, or with its own button.
  }
}

/** The ones the phone took. Those don't need a noise from their notification as well. */
export async function armReal(alerts: Alert[], doc: Doc, s: Settings, fresh: Record<string, FreshLine>): Promise<ReadonlySet<string>> {
  if (!native || native.state() === 'never') return held;
  try {
    held = new Set(await native.arm(alerts.map((a) => {
      const tune = alertMelody(a, doc, s);
      return { key: a.key, at: a.at, title: brief(alertText(a, doc, s, fresh)).title, sound: (tune && phoneSound(tune, s)) || null };
    })));
  } catch {
    held = new Set();
  }
  return held;
}
