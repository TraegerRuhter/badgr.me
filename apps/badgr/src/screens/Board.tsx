/** On a big screen with nothing open: the next thing to ring, large enough to read from the door. */
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { DAY, clockParts, minuteOfDay, mutes, nextAlert, sayAway, sayDay, sayDayShort, words, type Alert, type Settings } from '@alarmed/core';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { goTab, page } from '../state/ui';
import { T, useTheme } from '../ui/theme';

const what = (a: Alert, s: Settings): string =>
  a.kind === 'nag' ? `${words(s).again} ${a.nag}` : a.kind === 'heads' ? words(s).headsUp : a.kind === 'round' ? `Round ${a.round + 1}` : a.type === 'timer' ? (a.kind === 'timerNag' ? 'Time’s up' : 'Timer') : '';

export function Board() {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const now = useNow();
  const rows = useMemo(
    () => [...doc.reminders, ...doc.timers].flatMap((x) => {
      const a = nextAlert(x, s, now);
      return a && a.at < now + 7 * DAY ? [{ a, title: x.title || (a.type === 'timer' ? 'Timer' : 'Untitled') }] : [];
    }).sort((x, y) => x.a.at - y.a.at).slice(0, 9),
    [doc.reminders, doc.timers, s, now],
  );
  const clock = (at: number, big: number, small: number) => {
    const c = clockParts(minuteOfDay(at), s);
    return <T weight="digits" style={{ fontSize: big, lineHeight: big * 1.05 }} numberOfLines={1}>{c.digits}<T weight="digits" ink="quiet" style={{ fontSize: small }}>{c.suffix ? ` ${c.suffix}` : ''}</T></T>;
  };
  const says = (at: number, title: string) => `Rings ${sayDay(at, now, s)} ${clockParts(minuteOfDay(at), s).digits} ${clockParts(minuteOfDay(at), s).suffix}, ${title}`;
  const go = (a: Alert) => () => {
    goTab(a.type === 'timer' ? 'timers' : 'reminders');
    page.edit(a.itemId);
  };
  const [first, ...rest] = rows;
  const rowTime = Math.min(t.type.time * 1.15, 36);
  return (
    <ScrollView role="complementary" aria-label="What rings next" style={{ borderLeftWidth: 1, borderLeftColor: t.color.line }} contentContainerStyle={styles.all}>
      <View style={styles.head}>
        <T size="title" weight="label" style={{ flexGrow: 1 }}>{first ? 'Rings next' : 'Nothing to ring'}</T>
        {first && <T size="head" weight="label" ink="quiet">{sayAway(first.a.at, now)}</T>}
      </View>
      <View style={{ height: 3, backgroundColor: t.color.text }} />
      {!first && <T ink="quiet" style={{ paddingTop: 12 }}>{s['alerts.paused'] ? 'Everything is paused.' : mutes(doc, s, now).includes('alerts.reminders') ? 'Reminders are switched off in Settings.' : 'Not in the next 7 days.'}</T>}
      {first && (
        <Pressable role="button" aria-label={says(first.a.at, first.title)} onPress={go(first.a)} style={styles.first}>
          {clock(first.a.at, 132, 40)}
          <T weight="label" numberOfLines={3} style={{ fontSize: 40, lineHeight: 44 }}>{first.title}</T>
          <T size="head" ink="quiet">{[sayDay(first.a.at, now, s), what(first.a, s)].filter(Boolean).join(' · ')}</T>
        </Pressable>
      )}
      {rest.map(({ a, title }) => (
        <Pressable key={a.key} role="button" aria-label={says(a.at, title)} onPress={go(a)} style={[styles.row, { borderTopColor: t.color.line }]}>
          <View style={{ width: rowTime * 3.6 }}>{clock(a.at, rowTime, rowTime / 2)}</View>
          <T size="head" weight="label" numberOfLines={2} style={{ flex: 1, paddingVertical: 6 }}>{title}</T>
          <T size="small" ink="quiet">{[sayDay(a.at, now, s) === 'Today' ? '' : sayDayShort(a.at, now, s), what(a, s)].filter(Boolean).join(' · ')}</T>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 28, paddingTop: 26, paddingBottom: 40 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12, paddingBottom: 6 },
  first: { paddingTop: 14, paddingBottom: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50, borderTopWidth: 1 },
});
