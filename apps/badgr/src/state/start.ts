import { AppState } from 'react-native';
import { keepQuietly } from '../device/disk';
import { askedFor, install, onNewVersion, reload } from '../device/install';
import { readClock } from '../device/locale';
import { onRegion } from '../device/position';
import { importOnOpen } from './apple';
import { backUp, backups, bringOldBackups } from './backups';
import { startSync } from './sync';
import { addReminder, addTimer, open, say } from './ui';
import { get } from './store';
import { crossedRegion, startWatching } from './watch';

/** Everything that runs whether or not a screen is showing. iOS may start badgr.me with none. */
export function startApp(): void {
  readClock();
  startWatching();
  keepQuietly();
  onRegion(crossedRegion);
  void startSync();
  void install();
  onNewVersion(() => say('There’s a new version of badgr.me.', { action: { label: 'Use it', run: reload }, ms: 20_000 }));
  void importOnOpen();
  AppState.addEventListener('change', (to) => to === 'active' && void importOnOpen());
  // The first copy is taken straight away: whatever came over from Alarmed is worth keeping as it arrived.
  void bringOldBackups().finally(() => {
    if (get().s['keep.backup'] !== 'off' && !backups().some((b) => b.auto) && get().doc.reminders.length) void backUp(true);
  });
  const want = askedFor();
  if (want === 'reminder') addReminder();
  if (want === 'timer') addTimer();
  if (want === 'move') open({ kind: 'move' });
}
