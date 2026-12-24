import { StyleSheet, View } from 'react-native';
import { dayOf, sayDuration, sayTime, sayWhen, snoozeChoices, type Reminder } from '@alarmed/core';
import { useNow } from '../state/clock';
import { useSettings } from '../state/store';
import { Key } from './kit';
import { T, useTheme } from './theme';

/** Every way to put it off, each with the time it would come back. */
export function SnoozeGrid({ r, onPick, columns = 3 }: { r: Reminder; onPick: (at: number, usual: boolean) => void; columns?: number }) {
  const s = useSettings();
  const t = useTheme();
  const now = useNow();
  return (
    <View style={styles.grid}>
      {snoozeChoices(r, now, s).map((c) => {
        const clock = sayTime(c.at, s);
        const name = c.minutes !== null ? sayDuration(c.minutes) : c.name === 'hour' ? 'Next hour' : c.name === 'tonight' ? 'Tonight' : 'Tomorrow';
        const when = dayOf(c.at, s) - dayOf(now, s) > 1 ? sayWhen(c.at, now, s) : clock;
        const usual = c.name === 'usual';
        return (
          <View key={c.id} style={{ width: `${100 / columns}%`, padding: 3 }}>
            <Key label={`${name} ${when}, snooze`} onPress={() => onPick(snoozeChoices(r, Date.now(), s).find((x) => x.id === c.id)?.at ?? c.at, usual)} on={usual ? true : undefined} role="button" style={styles.key}>
              <T weight="strong" numberOfLines={1} color={usual ? t.color.ground : undefined}>{name}</T>
              <T size="small" numberOfLines={1} color={usual ? t.color.ground : t.color.quiet}>{when}</T>
            </Key>
          </View>
        );
      })}
    </View>
  );
}
const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -3 },
  key: { flexDirection: 'column', gap: 0, paddingHorizontal: 4, minHeight: 56 },
});
