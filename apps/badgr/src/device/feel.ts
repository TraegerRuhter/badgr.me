import * as Haptics from 'expo-haptics';
import { buzz, type Moment } from '@alarmed/core';
import { get } from '../state/store';

export function feel(moment: Moment): void {
  const b = buzz(moment, get().s);
  if (!b) return;
  const hit =
    b.style === 'select' ? Haptics.selectionAsync()
    : b.style === 'success' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    : b.style === 'warning' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    : Haptics.impactAsync({ light: Haptics.ImpactFeedbackStyle.Light, medium: Haptics.ImpactFeedbackStyle.Medium, heavy: Haptics.ImpactFeedbackStyle.Heavy }[b.style]);
  hit.catch(() => {});
}
export const canFeel = true;
