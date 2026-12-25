import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MIN, appRules, clockParts, dayOf, minuteOfDay, sayAway, sayDay, sayDuration, sayTime, sayWhen, snapTime, snoozeChoices, snoozeMinutes, snoozeUntil, type Reminder } from '@alarmed/core';
import { useNow } from '../state/clock';
import { useSettings } from '../state/store';
import { Key, Strip } from './kit';
import { Ruler, following } from './Tape';
import { T, useTheme } from './theme';

/** Every way to put it off, each with the time it would come back. */
export function SnoozeGrid({ r, onPick, onBack, columns = 3 }: { r: Reminder; onPick: (at: number, usual: boolean) => void; /** Where it can be backed out of. */ onBack?: () => void; columns?: number }) {
  const s = useSettings();
  const t = useTheme();
  const now = useNow();
  const [own, setOwn] = useState(false);
  const fontSize = Math.min(t.type.head * t.labelScale, 28);
  if (own) return <Until r={r} onBack={() => setOwn(false)} onPick={(at) => onPick(at, false)} />;
  return (
    <View>
    <Strip cols={t.type.head > 19 ? Math.min(2, columns) : columns} label="Put it off">
      {snoozeChoices(r, now, s).map((c) => {
        const clock = sayTime(c.at, s);
        const name = c.minutes !== null ? sayDuration(c.minutes) : c.name === 'hour' ? 'Next hour' : c.name === 'tonight' ? 'Tonight' : 'Tomorrow';
        const when = dayOf(c.at, s) - dayOf(now, s) > 1 ? sayWhen(c.at, now, s) : clock;
        const usual = c.name === 'usual';
        return (
            <Key key={c.id} label={`${name} ${when}, snooze`} onPress={() => onPick(snoozeChoices(r, Date.now(), s).find((x) => x.id === c.id)?.at ?? c.at, usual)} on={usual ? true : undefined} role="button" style={styles.key}>
              <T weight="label" size="head" numberOfLines={1} color={usual ? t.color.ground : undefined} style={{ fontSize }}>{name}</T>
              <T size="small" numberOfLines={1} color={usual ? t.color.ground : t.color.quiet}>{when}</T>
            </Key>
        );
      })}
      {appRules(s).pickSnooze && (
        <Key label="Pick a time to snooze until" onPress={() => setOwn(true)} style={styles.key}>
          <T weight="label" size="head" numberOfLines={1} style={{ fontSize }}>Pick</T>
          <T size="small" ink="quiet" numberOfLines={1}>a time</T>
        </Key>
      )}
    </Strip>
    {onBack && <Key label="Back" icon="back" tone="plain" onPress={onBack} style={styles.back} />}
    </View>
  );
}

/** Any other time: slide to it, and see what would follow. It moves this ring only, not the ones it repeats on. */
function Until({ r, onBack, onPick }: { r: Reminder; onBack: () => void; onPick: (at: number) => void }) {
  const s = useSettings();
  const now = useNow();
  const [at, setAt] = useState(() => snapTime(Date.now() + snoozeMinutes(r, s) * MIN));
  const [live, setLive] = useState<number | null>(null);
  // Looked at for longer than it was set for: it can't be in the past.
  const least = snapTime(now + 2.5 * MIN);
  if (at < least && live === null) setAt(least);
  const shown = live ?? at;
  const c = clockParts(minuteOfDay(shown), s);
  const follow = useCallback((to: number) => following(snoozeUntil(r, to), s, to), [r, s]);
  const by = (min: number) => () => setAt(Math.max(least, at + min * MIN));
  return (
    <View role="group" aria-label="Pick a time" style={styles.until}>
      <View style={styles.top}>
        <T weight="digits" size="huge" aria-live="polite">{c.digits}<T weight="digits" size="head" ink="quiet">{c.suffix ? ` ${c.suffix}` : ''}</T></T>
        <T weight="label" ink="quiet" size="head" numberOfLines={1} style={styles.away}>{[sayDay(shown, now, s), sayAway(shown, now)].join(', ')}</T>
      </View>
      {appRules(s).ruler ? <Ruler at={at} onChange={setAt} onLive={setLive} follow={follow} id={r.id} /> : (
        <Strip label="Move it">{[-60, -5, 5, 60].map((m) => <Key key={m} label={`${m < 0 ? '−' : '+'}${Math.abs(m) === 60 ? '1h' : '5m'}`} say={`${sayDuration(Math.abs(m))} ${m < 0 ? 'earlier' : 'later'}`} onPress={by(m)} />)}</Strip>
      )}
      <Strip cols={3}>
        <Key label="Back" icon="back" onPress={onBack} />
        <Key label={`Snooze until ${sayTime(shown, s)}`} on role="button" onPress={() => onPick(at)} testID="snooze-until" />
      </Strip>
    </View>
  );
}

const styles = StyleSheet.create({
  key: { flexDirection: 'column', gap: 0, paddingHorizontal: 4, minHeight: 56 },
  back: { alignSelf: 'flex-start', marginLeft: -10, marginTop: 6 },
  until: { gap: 8 },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  away: { flexShrink: 1 },
});
