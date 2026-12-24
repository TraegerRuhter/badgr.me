import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clockParts, glance, isLive, isOpen, minuteOfDay, sayThen, viewTimer, type Mark } from '@alarmed/core';
import { useNow } from '../state/clock';
import { useMay } from '../state/may';
import { setting, use, useSettings } from '../state/store';
import { page, setUi, type Tab, useUi } from '../state/ui';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { Field, IconKey, Key } from '../ui/kit';
import { EDGE, RAIL, Stripe, useColumns } from '../ui/Stripe';
import { DayTape } from '../ui/Tape';
import { T, useFlat, useTheme } from '../ui/theme';

const FACE = 58;
/** Already the biggest words on the page. Any bigger and they run under the search button. */
const WORD = 30;

/** The top of every page: the time, the badger on its stripe, and what you're looking at. */
export function Header({ tab, onMark }: { tab: Tab; /** Somebody touched something on the tape. */ onMark?: (m: Mark) => void }) {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const now = useNow();
  const inset = useSafeAreaInsets();
  const flat = useFlat();
  const cols = useColumns();
  const query = useUi((u) => u.query);
  const showDone = useUi((u) => u.showDone);
  const g = glance(doc, s, now);
  const worst = doc.reminders.reduce((n, r) => Math.max(n, isOpen(r) && !r.pausedAt ? r.snoozes : 0), 0);
  // One late thing raises an eyebrow. Five and it's showing teeth.
  const level = g.late ? Math.max(worst, [0, 1, 3, 3, 5, 5, 8][Math.min(6, g.late)]) : 0;
  const clock = clockParts(minuteOfDay(now), s);
  const ends = doc.timers.flatMap((x) => { const at = isLive(x) ? viewTimer(x, now).finishAt : null; return at !== null && at > now ? [{ at, title: x.title }] : []; }).sort((a, b) => a.at - b.at)[0];

  const big = Math.min(t.type.title * 1.12, WORD) * t.labelScale;
  const word = (label: string, on: boolean, go?: () => void) => (
    <Pressable key={label} role={go ? 'tab' : undefined} aria-selected={go ? on : undefined} aria-label={label} disabled={!go} onPress={go} hitSlop={6} style={styles.word}>
      <T size="title" weight="label" ink={on ? 'text' : 'quiet'} maxFontSizeMultiplier={1.1} style={{ opacity: on ? 1 : 0.8, fontSize: big, lineHeight: Math.round(big * 1.12) }} role={on ? 'heading' : undefined} aria-level={on ? 1 : undefined}>{label}</T>
    </Pressable>
  );
  const line =
    tab === 'reminders' ? (
      showDone ? <T size="small" ink="quiet">Untick one to put it back.</T> : (
        <T size="small" ink="quiet" numberOfLines={1}>
          {g.next ? `Next ${sayThen(g.next.at, now, s)}, ${g.next.title || 'untitled'}` : g.today ? `${g.today} today` : g.late ? `${g.late} late, and nothing else coming.` : 'All quiet.'}
        </T>
      )
    ) : tab === 'timers' ? <T size="small" ink="quiet">{ends ? `Next ${sayThen(ends.at, now, s)}${ends.title ? `, ${ends.title}` : ''}` : 'Nothing running down.'}</T>
    : tab === 'places' ? <T size="small" ink="quiet">{doc.places.filter(isLive).length ? 'Rings when you get there, or leave.' : 'No places yet.'}</T>
    : <T size="small" ink="quiet">It goes all the way down.</T>;

  return (
    <View style={{ paddingTop: inset.top + 6, zIndex: 2 }}>
      <View style={[styles.top, { paddingLeft: EDGE }]}>
        <View style={{ width: cols.time - (t.face ? (FACE - RAIL) / 2 + 2 : 0), alignItems: 'flex-end' }}>
          <T size="time" weight="digits" ink="quiet" aria-label={`It’s ${clock.digits} ${clock.suffix}`}>{clock.digits}</T>
        </View>
        {t.face ? (
          <View style={styles.face} testID="face"><Badger size={FACE} level={level} /></View>
        ) : <Stripe end="top" />}
        <View style={[styles.words, { marginLeft: t.face ? 6 : 4 }]} role={tab === 'reminders' ? 'tablist' : undefined}>
          {tab === 'reminders' && [
            word('Open', !showDone, () => setUi({ showDone: false, picked: null })),
            word('Done', showDone, () => setUi({ showDone: true, picked: null })),
          ]}
          {tab === 'places' && word('Places', true)}
          {tab === 'timers' && word('Timers', true)}
          {tab === 'settings' && word('Settings', true)}
        </View>
        {tab !== 'settings' && (
          <IconKey icon={query === null ? 'search' : 'close'} label={query === null ? 'Search' : 'Stop searching'} onPress={() => setUi({ query: query === null ? '' : null })} />
        )}
      </View>
      <View style={[styles.under, { paddingLeft: EDGE + cols.time }]}>
        <Stripe />
        <View style={styles.line}>
          {query !== null && tab !== 'settings' ? (
            <Field label="Search" autoFocus value={query} onChangeText={(q) => setUi({ query: q })} placeholder={tab === 'timers' ? 'Find a timer' : 'Find a reminder'} autoCorrect={false} returnKeyType="search" style={{ marginBottom: 6 }} />
          ) : line}
        </View>
      </View>
      {onMark && query === null && !showDone && !flat && <DayTape onPick={onMark} />}
      {tab !== 'settings' && <Notice />}
    </View>
  );
}

/** At most one thing at a time, the worst first, and always with the way to fix it. */
function Notice() {
  const s = useSettings();
  const unsaved = use((x) => x.unsaved);
  const has = use((x) => x.doc.reminders.some(isOpen) || x.doc.timers.some(isLive));
  const missed = useUi((u) => u.missed.length);
  const may = useMay();
  if (unsaved) return <Strip icon="warning" bad text="There’s no room to save. Your last change isn’t stored." label="Fix it" onPress={() => page.open({ kind: 'backups' })} />;
  if (s['alerts.paused']) return <Strip icon="mute" bad text="Everything is paused. Nothing will ring." label="Turn it on" onPress={() => setting('alerts.paused', false)} />;
  if (missed) return <Strip icon="bell" text={`${missed} went off while badgr.me was closed.`} label="See" onPress={() => page.open({ kind: 'missed' })} />;
  if (has && may !== null && may !== 'yes') return <Strip icon="bell" bad={may === 'no'} text={may === 'ask' ? "badgr.me isn’t allowed to notify you yet." : "Notifications are blocked, so it only rings while it’s open."} label="Fix it" onPress={() => page.open({ kind: 'checkup' })} />;
  return null;
}
function Strip({ icon, text, label, onPress, bad }: { icon: IconName; text: string; label: string; onPress: () => void; bad?: boolean }) {
  const t = useTheme();
  return (
    <View role="alert" style={[styles.strip, { backgroundColor: bad ? t.color.lateWash : t.color.accentWash, borderColor: bad ? t.color.late : t.color.accent }]}>
      <Icon name={icon} size={20} color={bad ? t.color.late : t.color.accent} />
      <T size="small" style={styles.stripText}>{text}</T>
      <Key label={label} size="small" tone="plain" onPress={onPress} style={{ paddingHorizontal: 10 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingRight: 6 },
  face: { width: FACE, height: FACE, marginBottom: -4, zIndex: 3 },
  words: { flex: 1, flexDirection: 'row', gap: 14, alignItems: 'baseline' },
  word: { minHeight: 44, justifyContent: 'center' },
  under: { flexDirection: 'row', minHeight: 26, marginTop: -2 },
  line: { flex: 1, paddingLeft: 4, paddingRight: 16, justifyContent: 'center', paddingBottom: 4 },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderBottomWidth: 1, paddingLeft: 18, paddingRight: 4, minHeight: 48 },
  stripText: { flex: 1, paddingVertical: 6 },
});
