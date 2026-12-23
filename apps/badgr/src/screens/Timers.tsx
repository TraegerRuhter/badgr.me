import { memo, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  DAY, appRules, blankTimer, isLive, matches, ownColor, sayClock, sayDuration, sayTimer, sayWhen, viewTimer, type SwipeAction, type Timer, type TimerView,
} from '@alarmed/core';
import { copyTimer, drop, moreTime, nextStep, playPause, quiet, rewind, runNow, shareItem } from '../state/do';
import { useNow } from '../state/clock';
import { get, use, useSettings } from '../state/store';
import { addTimer, edit, open, useUi } from '../state/ui';
import { feel } from '../device/feel';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import { Fold, Key } from '../ui/kit';
import { EDGE, RAIL, Stripe, useColumns } from '../ui/Stripe';
import { SwipeRow, type RowButton } from '../ui/SwipeRow';
import { T, useTheme } from '../ui/theme';
import { Header } from './Header';

/** Only a row that is moving redraws, and only as often as its last digit changes. */
function useLive(moving: boolean, tenths: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  const beat = useNow();
  useEffect(() => {
    if (!moving) return undefined;
    const id = setInterval(() => setNow(Date.now()), tenths ? 80 : 200);
    return () => clearInterval(id);
  }, [moving, tenths]);
  return Math.max(now, beat);
}

/** The stripe fills as time passes, with a notch where each step ends. */
function Progress({ timer, v, hot }: { timer: Timer; v: TimerView; hot: boolean }) {
  const t = useTheme();
  const total = timer.steps.reduce((n, x) => n + x.seconds, 0);
  let sum = 0;
  const notches = timer.kind === 'queue' && total > 0 ? timer.steps.slice(0, -1).map((x) => (sum += x.seconds) / total) : [];
  const pass = timer.kind === 'queue' && v.loops > 1 ? Math.min(1, v.progress * v.loops - v.loop) : v.progress;
  const wide = Math.max(t.stripe, 4);
  if (timer.kind === 'up' || v.state === 'ready') return <Stripe />;
  return (
    <View style={styles.rail}>
      <View style={{ width: wide, flex: 1, backgroundColor: t.color.line }}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: `${(hot ? 1 : pass) * 100}%`, backgroundColor: hot ? t.color.late : t.color.accent }} />
        {notches.map((n, i) => <View key={i} style={{ position: 'absolute', left: -4, right: -4, height: 2, top: `${n * 100}%`, backgroundColor: t.color.text }} />)}
      </View>
    </View>
  );
}

const TimerRow = memo(function TimerRow({ timer, expanded, onExpand }: { timer: Timer; expanded: boolean; onExpand: (id: string | null) => void }) {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const cols = useColumns();
  const rules = appRules(s);
  const moving = timer.run.startedAt !== null;
  const now = useLive(moving, rules.tenths);
  const v = viewTimer(timer, now);
  const over = v.state === 'finished';
  const hot = over && timer.run.ackAt === null;
  const color = doc.categories.find((c) => c.id === timer.categoryId && isLive(c))?.color;
  const step = timer.kind === 'queue' ? timer.steps[v.step] : null;
  const days = Math.floor(v.shownMs / DAY);
  const clock = v.state === 'ready' && timer.kind === 'up' ? '0:00' : sayClock(days ? v.shownMs % DAY : v.shownMs, { up: timer.kind === 'up', tenths: rules.tenths && moving && !over });
  const facts = [
    step ? `${v.state === 'waiting' ? 'Next up when you’re ready' : `${v.step + 1} of ${timer.steps.length}`}${v.loops > 1 ? `, round ${v.loop + 1} of ${v.loops}` : ''}` : v.loops > 1 && v.state !== 'ready' ? `Round ${v.loop + 1} of ${v.loops}` : '',
    over ? "Time's up" : timer.kind === 'up' ? (timer.since && moving ? `Since ${sayWhen(now - v.shownMs, now, s)}` : 'Counts up') : v.state === 'ready' ? sayTimer(timer, s) : `of ${sayDuration((v.leftMs / (1 - v.progress || 1)) / 60_000)}`,
    v.state === 'paused' ? 'Paused' : '',
    v.finishAt !== null && rules.showFinish ? `Ends ${sayWhen(v.finishAt, now, s).replace(/^Today /, '')}` : '',
  ].filter(Boolean);
  const title = timer.title || (timer.kind === 'up' ? 'Stopwatch' : sayTimer(timer, s));

  const shownAs = step && moving ? `${title}: ${step.title || `Step ${v.step + 1}`}` : title;

  const act = (a: SwipeAction) => {
    if (a === 'delete') drop('timers', [timer.id]);
    if (a === 'edit') edit(timer.id);
    if (a === 'notes') open({ kind: 'notes', id: timer.id, of: 'timers' });
    if (a === 'pause') playPause(timer.id);
  };
  const buttons: RowButton[] = [
    { label: 'Notes', icon: 'note', run: () => open({ kind: 'notes', id: timer.id, of: 'timers' }) },
    { label: 'Share', icon: 'share', run: () => void shareItem(timer.id) },
    { label: 'Copy', icon: 'copy', run: () => copyTimer(timer.id) },
    { label: 'Delete', icon: 'trash', bad: true, run: () => drop('timers', [timer.id]) },
  ];
  const main = hot ? 'Stop' : v.state === 'running' ? 'Pause' : v.state === 'waiting' ? 'Next' : over ? 'Again' : v.state === 'paused' ? 'Carry on' : 'Start';
  const plus = `+${sayDuration(rules.plusMs / 60_000)}`;
  return (
    <SwipeRow act={act} buttons={buttons} only={['delete', 'edit', 'notes', 'pause', 'buttons', 'none']}>
      <View style={[styles.row, { minHeight: t.row.min + 6, paddingLeft: EDGE }]}>
        <View style={[styles.time, { width: cols.time }]}>
          {days > 0 && <T size="time" weight="digits" numberOfLines={1}>{days}d</T>}
          <T size={days ? 'small' : clock.length > 6 ? 'head' : 'time'} weight="digits" numberOfLines={1} role="timer" aria-label={`${title}: ${clock}`} color={hot ? t.color.late : v.state === 'ready' || v.state === 'paused' ? t.color.quiet : t.color.text}>{clock}</T>
        </View>
        <Progress timer={timer} v={v} hot={hot} />
        <Pressable role="button" aria-expanded={expanded} aria-label={`${shownAs}, ${clock}, ${facts.join(', ')}`} onPress={() => { feel('tap'); onExpand(expanded ? null : timer.id); }} style={styles.main}>
          <View style={styles.title}>
            {color && <View style={[styles.dot, { backgroundColor: ownColor(color, t) }]} />}
            <T size="head" weight={t.boldTitles ? 'strong' : 'text'} numberOfLines={expanded ? 5 : 1} style={{ flexShrink: 1 }}>{shownAs}</T>
          </View>
          <T size="small" ink={hot ? 'late' : 'quiet'} numberOfLines={expanded ? 3 : 1}>{facts.join(' · ')}</T>
        </Pressable>
        <Key label={`${main} ${title}`} hideLabel onPress={() => (hot ? quiet(timer.id) : playPause(timer.id))} style={[styles.go, { backgroundColor: hot ? t.color.late : v.state === 'running' ? t.color.key : 'transparent', borderColor: hot ? t.color.late : t.color.quiet }]}>
          <Icon name={hot ? 'check' : v.state === 'running' ? 'pause' : v.state === 'waiting' ? 'skip' : over ? 'reopen' : 'play'} size={20} color={hot ? t.color.onLate : t.color.text} />
        </Key>
      </View>
      <Fold open={expanded}>
        <View style={[styles.under, { paddingLeft: EDGE + cols.time }]}>
          <Stripe />
          <View style={styles.drawer}>
            <View style={styles.line}>
              {timer.kind !== 'up' && <Key label={plus} onPress={() => moreTime(timer.id)} style={styles.grid} />}
              {timer.kind !== 'up' && !over && <Key label={plus.replace('+', '−')} say={`${plus.replace('+', '−')}, take it off`} onPress={() => moreTime(timer.id, true)} style={styles.grid} />}
              {timer.kind === 'queue' && !over && <Key label="Next" onPress={() => nextStep(timer.id)} style={styles.grid} />}
              <Key label="Reset" onPress={() => rewind(timer.id)} disabled={v.state === 'ready'} style={styles.grid} />
            </View>
            <View style={styles.line}>
              <Key label="Edit" icon="pencil" stacked tone="plain" onPress={() => edit(timer.id)} style={styles.grid} />
              <Key label="Notes" icon="note" stacked tone="plain" onPress={() => open({ kind: 'notes', id: timer.id, of: 'timers' })} style={styles.grid} />
              <Key label="Copy" icon="copy" stacked tone="plain" onPress={() => copyTimer(timer.id)} style={styles.grid} />
              <Key label="Share" icon="share" stacked tone="plain" onPress={() => void shareItem(timer.id)} style={styles.grid} />
              <Key label="Delete" icon="trash" stacked tone="plain" onPress={() => drop('timers', [timer.id])} style={styles.grid} />
            </View>
          </View>
        </View>
      </Fold>
    </SwipeRow>
  );
});

export function Timers() {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const cols = useColumns();
  const query = useUi((u) => u.query) ?? '';
  const [expanded, setExpanded] = useState<string | null>(null);
  const { quickTimers } = appRules(s);
  const now = useNow();
  const all = doc.timers.filter((x) => isLive(x) && matches(x, query, doc));
  const going = all.filter((x) => x.run.startedAt !== null || x.run.bankedMs > 0).sort((a, b) => rank(a, now) - rank(b, now));
  const cats = doc.categories.filter((c) => isLive(c) && c.scope === 'timer');
  const rest = all.filter((x) => !going.includes(x)).sort((a, b) => (a.title || '~').localeCompare(b.title || '~'));
  const byCat = s['list.group'] === 'category' && rest.some((x) => x.categoryId);
  const groups = byCat
    ? [...cats.map((c) => ({ id: c.id, title: c.name, list: rest.filter((x) => x.categoryId === c.id) })), { id: 'none', title: 'No category', list: rest.filter((x) => !cats.some((c) => c.id === x.categoryId)) }]
    : [{ id: 'ready', title: 'Ready', list: rest }];
  const quick = (seconds: number) => {
    const spare = doc.timers.find((x) => isLive(x) && !x.title && x.kind === 'down' && x.seconds === seconds && x.loops === 1 && viewTimer(x, now).state === 'ready');
    startOne(spare, seconds);
  };
  const section = (title: string, list: Timer[]) => list.length > 0 && (
    <View key={title}>
      <View style={[styles.head, { paddingLeft: EDGE }]}>
        <View style={{ width: cols.time }} />
        <Stripe />
        <T size="head" weight="heavy" role="heading" aria-level={2} style={styles.headText}>{title}</T>
      </View>
      {list.map((x) => <TimerRow key={x.id} timer={x} expanded={expanded === x.id} onExpand={setExpanded} />)}
    </View>
  );
  return (
    <View style={styles.fill}>
      <Header tab="timers" />
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
        {!query && (
          <View style={styles.quick} role="group" aria-label="Start one now">
            {quickTimers.map((sec, i) => {
              const text = sec % 3600 === 0 ? [`${sec / 3600}`, 'hr'] : sec % 60 === 0 ? [`${sec / 60}`, 'min'] : [`${sec < 60 ? sec : sayClock(sec * 1000)}`, sec < 60 ? 'sec' : ''];
              return (
                <Key key={i} label={`Start ${sayDuration(sec / 60)} now`} onPress={() => quick(sec)} style={styles.quickKey}>
                  <T size="time" weight="digits">{text[0]}</T>
                  <T size="small" ink="quiet">{text[1]}</T>
                </Key>
              );
            })}
          </View>
        )}
        {section('Going', going)}
        {groups.map((g) => section(g.title, g.list))}
        {all.length > 0 && <View style={{ height: 28, flexDirection: 'row', paddingLeft: EDGE + cols.time }}><Stripe end="bottom" /></View>}
        {!all.length && (
          <View style={{ marginLeft: cols.title + 8, paddingTop: 36, paddingRight: 20, gap: 6 }}>
            {t.face && !query && <Badger size={112} />}
            <T size="title" weight="heavy">{query ? `Nothing matches “${query}”.` : 'Nothing on the clock.'}</T>
            {!query && <T ink="quiet">Tap a number up there to start one, or build a queue for a workout or a recipe.</T>}
            {!query && <Key label="Build a queue" icon="queue" tone="ghost" onPress={() => addTimer({ kind: 'queue' })} style={{ alignSelf: 'flex-start', marginTop: 8 }} />}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
function startOne(spare: Timer | undefined, seconds: number): void {
  runNow(spare ?? { ...blankTimer(Date.now(), get().s), seconds });
}
/** Finished first, then the one that ends soonest, then paused, then count-ups. */
function rank(t: Timer, now: number): number {
  const v = viewTimer(t, now);
  if (v.state === 'finished') return t.run.ackAt === null ? -1 : 9e14;
  if (v.state === 'waiting') return 0;
  if (t.kind === 'up') return 8e14;
  return (v.state === 'paused' ? 5e14 : 1) + v.leftMs;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  rail: { width: RAIL, alignItems: 'center', alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center' },
  time: { alignItems: 'flex-end' },
  main: { flex: 1, justifyContent: 'center', gap: 2, paddingLeft: 4, paddingVertical: 10, minHeight: 48 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  go: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, paddingHorizontal: 0, marginRight: 14, marginLeft: 8 },
  under: { flexDirection: 'row' },
  drawer: { flex: 1, paddingRight: 12, paddingBottom: 12, paddingLeft: 4, gap: 6 },
  line: { flexDirection: 'row', gap: 6 },
  grid: { flex: 1, paddingHorizontal: 2, gap: 4 },
  head: { flexDirection: 'row', minHeight: 42 },
  headText: { flex: 1, alignSelf: 'flex-end', paddingBottom: 4, paddingLeft: 4 },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4 },
  quickKey: { flexGrow: 1, flexBasis: 52, flexDirection: 'column', gap: 0, paddingHorizontal: 0, minHeight: 56 },
});
