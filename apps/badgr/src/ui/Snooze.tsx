import { StyleSheet } from 'react-native';
import { dayOf, sayDuration, sayTime, sayWhen, snoozeChoices, type Reminder } from '@alarmed/core';
import { useNow } from '../state/clock';
import { useSettings } from '../state/store';
import { Key, Strip } from './kit';
import { T, useTheme } from './theme';

/** Every way to put it off, each with the time it would come back. */
export function SnoozeGrid({ r, onPick, columns = 3 }: { r: Reminder; onPick: (at: number, usual: boolean) => void; columns?: number }) {
  const s = useSettings();
  const t = useTheme();
  const now = useNow();
  return (
    <Strip cols={t.type.head > 19 ? Math.min(2, columns) : columns} label="Put it off">
      {snoozeChoices(r, now, s).map((c) => {
        const clock = sayTime(c.at, s);
        const name = c.minutes !== null ? sayDuration(c.minutes) : c.name === 'hour' ? 'Next hour' : c.name === 'tonight' ? 'Tonight' : 'Tomorrow';
        const when = dayOf(c.at, s) - dayOf(now, s) > 1 ? sayWhen(c.at, now, s) : clock;
        const usual = c.name === 'usual';
        return (
            <Key key={c.id} label={`${name} ${when}, snooze`} onPress={() => onPick(snoozeChoices(r, Date.now(), s).find((x) => x.id === c.id)?.at ?? c.at, usual)} on={usual ? true : undefined} role="button" style={styles.key}>
              <T weight="label" size="head" numberOfLines={1} color={usual ? t.color.ground : undefined}>{name}</T>
              <T size="small" numberOfLines={1} color={usual ? t.color.ground : t.color.quiet}>{when}</T>
            </Key>
        );
      })}
    </Strip>
  );
}
const styles = StyleSheet.create({
  key: { flexDirection: 'column', gap: 0, paddingHorizontal: 4, minHeight: 56 },
});
