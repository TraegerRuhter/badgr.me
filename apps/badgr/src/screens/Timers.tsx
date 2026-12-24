import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type HostInstance, type ScrollViewInstance } from 'react-native';
import {
  DAY, appRules, blankTimer, isLive, matches, ownColor, sayClock, sayDuration, sayTimer, sayWhen, viewTimer, type SwipeAction, type Timer, type TimerView,
} from '@alarmed/core';
import { copyTimer, drop, moreTime, nextStep, playPause, quiet, rewind, runNow, shareItem } from '../state/do';
import { useNow } from '../state/clock';
import { get, use, useSettings } from '../state/store';
import { page, useUi } from '../state/ui';
import { feel } from '../device/feel';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import { Fold, Key, Mark, Strip } from '../ui/kit';
import { ShowCtx, useShow } from '../ui/show';
import { EDGE, RAIL, Stripe, useColumns } from '../ui/Stripe';
import { SwipeRow, type RowButton } from '../ui/SwipeRow';
import { useToastRoom } from '../ui/Toast';
import { T, useTheme } from '../ui/theme';
import { Header } from './Header';

/** Only a row that is moving redraws, only as its last digit changes, and only on the page you're looking at. */
function useLive(timer: Timer, tenths: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  const beat = useNow();
  const seen = useUi((u) => u.tab === 'timers');
  const moving = timer.run.startedAt !== null;
  useEffect(() => {
    if (!moving || !seen) return undefined;
    let id: ReturnType<typeof setTimeout>;
    const look = () => {
      const at = Date.now();
      setNow(at);
      const part = viewTimer(timer, at).shownMs % 1000;
      // A hair late rather than early: early, it would still be the old digit.
      id = setTimeout(look, tenths ? 80 : (timer.kind === 'up' ? 1000 - part : part || 1000) + 6);
    };
    id = setTimeout(look, 0);
    return () => clearTimeout(id);
  }, [moving, tenths, seen, timer]);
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
  const now = useLive(timer, rules.tenths);
  const v = viewTimer(timer, now);
  const over = v.state === 'finished';
  const hot = over && timer.run.ackAt === null;
  const color = doc.categories.find((c) => c.id === timer.categoryId && isLive(c))?.color;
  const step = timer.kind === 'queue' ? timer.steps[v.step] : null;
  const days = Math.floor(v.shownMs / DAY);
  const clock = v.state === 'ready' && timer.kind === 'up' ? '0:00' : sayClock(days ? v.shownMs % DAY : v.shownMs, { up: timer.kind === 'up', tenths: rules.tenths && moving && !over });
  const facts = [
    step ? `${v.state === 'waiting' ? 'Next up when you’re ready' : `${v.step + 1} of ${timer.steps.length}`}${v.loops > 1 ? `, round ${v.loop + 1} of ${v.loops}` : ''}` : v.loops > 1 && v.state !== 'ready' ? `Round ${v.loop + 1} of ${v.loops}` : '',
    over ? "Time’s up" : timer.kind === 'up' ? (timer.since && moving ? `Since ${sayWhen(now - v.shownMs, now, s)}` : 'Counts up') : v.state === 'ready' ? sayTimer(timer, s) : step && !expanded ? '' : `of ${sayDuration((v.leftMs / (1 - v.progress || 1)) / 60_000)}`,
    v.state === 'paused' ? 'Paused' : '',
    v.finishAt !== null && rules.showFinish ? `Ends ${sayWhen(v.finishAt, now, s).replace(/^Today /, '')}` : '',
  ].filter(Boolean);
  const title = timer.title || (timer.kind === 'up' ? 'Stopwatch' : sayTimer(timer, s));

  const shownAs = step && moving ? `${title}: ${step.title || `Step ${v.step + 1}`}` : title;

  const act = (a: SwipeAction) => {
    if (a === 'delete') drop('timers', [timer.id]);
    if (a === 'edit') page.edit(timer.id);
    if (a === 'notes') page.open({ kind: 'notes', id: timer.id, of: 'timers' });
    if (a === 'pause') playPause(timer.id);
  };
  const buttons: RowButton[] = [
    { label: 'Notes', icon: 'note', run: () => page.open({ kind: 'notes', id: timer.id, of: 'timers' }) },
    { label: 'Share', icon: 'share', run: () => void shareItem(timer.id) },
    { label: 'Copy', icon: 'copy', run: () => copyTimer(timer.id) },
    { label: 'Delete', icon: 'trash', bad: true, run: () => drop('timers', [timer.id]) },
  ];
  const main = hot ? 'Stop' : v.state === 'running' ? 'Pause' : v.state === 'waiting' ? 'Next' : over ? 'Again' : v.state === 'paused' ? 'Carry on' : 'Start';
  const plus = `+${sayDuration(rules.plusMs / 60_000)}`;
  const top = useRef<HostInstance>(null);
  return (
    <>
      <SwipeRow act={act} buttons={buttons} only={['delete', 'edit', 'notes', 'pause', 'buttons', 'none']}>
        <View ref={top} style={[styles.row, { minHeight: t.row.min + 6, paddingLeft: EDGE }]}>
          <View style={[styles.time, { width: cols.time }]}>
            {days > 0 && <T size="time" weight="digits" numberOfLines={1}>{days}d</T>}
            <T size={days ? 'small' : clock.length > 6 ? 'head' : 'time'} weight="digits" numberOfLines={1} role="timer" aria-label={`${title}: ${clock}`} color={hot ? t.color.late : v.state === 'ready' || v.state === 'paused' ? t.color.quiet : t.color.text}>{clock}</T>
          </View>
          <Progress timer={timer} v={v} hot={hot} />
          <Pressable role="button" aria-expanded={expanded} aria-label={`${shownAs}, ${clock}, ${facts.join(', ')}`} onPress={() => { feel('tap'); onExpand(expanded ? null : timer.id); }} style={styles.main}>
            <View style={styles.title}>
              {color && <Mark color={ownColor(color, t)} />}
              <T size="head" weight={t.boldTitles ? 'strong' : 'text'} numberOfLines={expanded ? 5 : 1} style={{ flexShrink: 1 }}>{shownAs}</T>
            </View>
            <T size="small" ink={hot ? 'late' : 'quiet'} numberOfLines={expanded ? 3 : 1}>{facts.join(' · ')}</T>
          </Pressable>
          {!expanded && <View pointerEvents="none" style={[styles.rule, { left: EDGE + cols.time + RAIL + 4, height: 1, backgroundColor: t.color.line }]} />}
          <Key label={`${main} ${title}`} hideLabel onPress={() => (hot ? quiet(timer.id) : playPause(timer.id))} style={[styles.go, { borderRadius: Math.min(23, t.radius.large), borderColor: hot ? t.color.late : t.color.edge }, hot && { backgroundColor: t.color.late }]}>
            <Icon name={hot ? 'check' : v.state === 'running' ? 'pause' : v.state === 'waiting' ? 'skip' : over ? 'reopen' : 'play'} size={20} color={hot ? t.color.onLate : t.color.text} />
          </Key>
        </View>
      </SwipeRow>
      {/* Outside, or a drag that just missed the hours in here would swipe it. */}
      <Fold open={expanded} top={top}>
        <View style={[styles.under, { paddingLeft: EDGE + cols.time }]}>
          <Stripe />
          <View style={styles.drawer}>
            <Strip>
              {timer.kind !== 'up' && <Key label={plus} onPress={() => moreTime(timer.id)} />}
              {timer.kind !== 'up' && !over && <Key label={plus.replace('+', '−')} say={`${plus.replace('+', '−')}, take it off`} onPress={() => moreTime(timer.id, true)} />}
              {timer.kind === 'queue' && !over && <Key label="Next" onPress={() => nextStep(timer.id)} />}
              <Key label="Reset" onPress={() => rewind(timer.id)} disabled={v.state === 'ready'} />
            </Strip>
            <Strip>
              <Key label="Edit" icon="pencil" stacked onPress={() => page.edit(timer.id)} />
              <Key label="Notes" icon="note" stacked onPress={() => page.open({ kind: 'notes', id: timer.id, of: 'timers' })} />
              <Key label="Copy" icon="copy" stacked onPress={() => copyTimer(timer.id)} />
              <Key label="Share" icon="share" stacked onPress={() => void shareItem(timer.id)} />
              <Key label="Delete" icon="trash" stacked onPress={() => drop('timers', [timer.id])} />
            </Strip>
          </View>
        </View>
      </Fold>
    </>
  );
});

export function Timers() {
  const room = useToastRoom();
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const cols = useColumns();
  const query = useUi((u) => u.query) ?? '';
  const [expanded, setExpanded] = useState<string | null>(null);
  const list = useRef<ScrollViewInstance>(null);
  const { frame, show, watch } = useShow(useCallback((y, animated) => list.current?.scrollTo({ y, animated }), []));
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
        <T size="head" weight="label" role="heading" aria-level={2} style={[styles.headText, { fontSize: t.type.head * t.labelScale * 1.12 }]}>{title}</T>
        <View pointerEvents="none" style={[styles.rule, { left: EDGE + cols.time + RAIL + 4, height: 3, backgroundColor: t.color.stripe }]} />
      </View>
      {list.map((x) => <TimerRow key={x.id} timer={x} expanded={expanded === x.id} onExpand={setExpanded} />)}
    </View>
  );
  return (
    <View style={styles.fill}>
      <Header tab="timers" />
      <View ref={frame} style={styles.fill}><ShowCtx value={show}><ScrollView ref={list} {...watch} contentContainerStyle={{ paddingBottom: 28 + room }} keyboardShouldPersistTaps="handled">
        {!query && (
          <Strip flush label="Start one now" cols={quickTimers.length > 6 ? Math.ceil(quickTimers.length / 2) : undefined}>
            {quickTimers.map((sec, i) => {
              const text = sec % 3600 === 0 ? [`${sec / 3600}`, 'hr'] : sec % 60 === 0 ? [`${sec / 60}`, 'min'] : [`${sec < 60 ? sec : sayClock(sec * 1000)}`, sec < 60 ? 'sec' : ''];
              return (
                <Key key={i} label={`Start ${sayDuration(sec / 60)} now`} onPress={() => quick(sec)} style={styles.quickKey}>
                  <T size="title" weight="digits">{text[0]}</T>
                  <T size="small" weight="label" ink="quiet">{text[1]}</T>
                </Key>
              );
            })}
          </Strip>
        )}
        {section('Going', going)}
        {groups.map((g) => section(g.title, g.list))}
        {all.length > 0 && <View style={{ height: 28, flexDirection: 'row', paddingLeft: EDGE + cols.time }}><Stripe end="bottom" /></View>}
        {!all.length && (
          <View style={{ marginLeft: cols.title + 8, paddingTop: 36, paddingRight: 20, gap: 6 }}>
            {t.face && !query && <Badger size={112} />}
            <T size="title" weight="label">{query ? `Nothing matches “${query}”.` : 'Nothing on the clock.'}</T>
            {!query && <T ink="quiet">Tap a number up there to start one, or build a queue for a workout or a recipe.</T>}
            {!query && <Key label="Build a queue" icon="queue" onPress={() => page.addTimer({ kind: 'queue' })} style={{ alignSelf: 'flex-start', marginTop: 8 }} />}
          </View>
        )}
      </ScrollView></ShowCtx></View>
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
  rule: { position: 'absolute', right: 0, bottom: 0 },
  go: { width: 46, height: 46, borderWidth: 1, paddingHorizontal: 0, marginRight: 14, marginLeft: 8 },
  under: { flexDirection: 'row' },
  drawer: { flex: 1, paddingRight: 12, paddingBottom: 14, paddingLeft: 4, gap: 8 },
  head: { flexDirection: 'row', minHeight: 50 },
  headText: { flex: 1, alignSelf: 'flex-end', paddingBottom: 6, paddingLeft: 4 },
  quickKey: { flexDirection: 'column', gap: 0, minHeight: 62 },
});
