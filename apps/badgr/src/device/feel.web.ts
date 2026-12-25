import { buzz, type Moment } from '@alarmed/core';
import { get } from '../state/store';

export function feel(moment: Moment): void {
  const b = buzz(moment, get().s);
  // Browsers ignore this until the page has been touched, and iPhones ignore it always.
  if (b && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(b.ms);
}
export const canFeel = typeof navigator !== 'undefined' && 'vibrate' in navigator;
