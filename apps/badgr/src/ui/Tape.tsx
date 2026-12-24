/** Time, to scale. Along the top of the list the stripe is now; in an editor you drag the hours under a needle. */
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path, Rect } from 'react-native-svg';
import {
  DAY, DAY_NAMES, HOUR, MIN, clockParts, floorMinute, marksIn, marksOf, minuteOfDay, parts, quietIn, sayDate, sayDay, sayThen, snapTime, tapeAhead, viewTimer, type Mark, type Reminder, type Theme,
} from '@alarmed/core';
import { feel } from '../device/feel';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { EDGE, RAIL, useColumns } from './Stripe';
import { T, useTheme } from './theme';

const WEB = Platform.OS === 'web';
const n1 = (n: number): number => Math.round(n * 10) / 10;
const bar = (x: number, top: number, w: number, h: number): string => `M${n1(x - w / 2)} ${top}h${w}v${h}h${-w}z`;

/** Slanting lines from `a` to `b`, cut off square at both ends: nothing rings in here. */
function hatch(a: number, b: number, tall: number, gap = 6): string {
  let d = '';
  for (let x = Math.floor((a - tall) / gap) * gap; x < b; x += gap) {
    const from = Math.max(x, a);
    const to = Math.min(x + tall, b);
    if (to > from) d += `M${n1(from)} ${n1(tall - (from - x))}L${n1(to)} ${n1(tall - (to - x))}`;
  }
  return d;
}

function hourLabel(at: number, s: Parameters<typeof clockParts>[1]): { digits: string; suffix: string } {
  const c = clockParts(minuteOfDay(at), s);
  return { digits: c.digits.replace(/:00$/, ''), suffix: c.suffix };
}
const Hour = memo(function Hour({ at, x, y }: { at: number; x: number; y: number }) {
  const s = useSettings();
  const c = hourLabel(at, s);
  return (
    <View style={[styles.hour, { left: x - 24, top: y }]}>
      <T size="small" weight="digits" ink="quiet" maxFontSizeMultiplier={1.1} style={styles.hourText}>{c.digits}{c.suffix ? <T size="small" weight="digits" ink="quiet" maxFontSizeMultiplier={1.1} style={styles.hourSuffix}>{c.suffix}</T> : null}</T>
    </View>
  );
});

/* ------------------------------------------------------- along the top of the list */

const TOP_TALL = 60;
const TOP_BASE = 41;

/** The hours ahead. What you've been ignoring is scratched in to the left of the stripe; what's coming stands to the right. */
export function DayTape({ onPick }: { onPick: (m: Mark) => void }) {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const now = useNow();
  const cols = useColumns();
  const screen = useWindowDimensions().width;
  const [wide, setWide] = useState(Math.min(screen, 720));
  const ahead = tapeAhead(s);
  const zero = EDGE + cols.time + RAIL / 2;
  const scale = ahead === null ? 0 : (wide - zero) / ahead;
  const from = scale ? now - zero / scale : now;
  const to = now + (ahead ?? 0);
  const marks = useMemo(() => {
    if (scale <= 0) return [];
    // One you stopped, or a step that led to the next, isn't something you let go by.
    const waiting = new Set(doc.timers.filter((q) => q.run.ackAt === null && viewTimer(q, now).state === 'finished').map((q) => q.id));
    return marksIn(doc, s, from, to).filter((m) => m.at > now || m.type !== 'timer' || waiting.has(m.id));
  }, [doc, s, from, to, scale, now]);
  const quiet = useMemo(() => (scale > 0 ? quietIn(s, from, to) : []), [s, from, to, scale]);
  if (ahead === null || !marks.length) return null;

  const x = (at: number) => zero + (at - now) * scale;
  let soon = '';
  let after = '';
  let warn = '';
  let missed = '';
  let bugged = '';
  for (const m of marks) {
    const at = x(m.at);
    if (m.at <= now) {
      if (m.kind === 'nag') bugged += bar(at, TOP_BASE - 12, 1.5, 12);
      else if (m.kind !== 'heads') missed += `M${n1(at + 5)} 7L${n1(at - 2)} ${TOP_BASE}`;
    } else if (m.kind === 'nag') after += bar(at, TOP_BASE - 15, 1.5, 15);
    else if (m.kind === 'heads') warn += bar(at, TOP_BASE - 22, 2, 22);
    else soon += bar(at, 7, 3.5, TOP_BASE - 7);
  }
  const step = [1, 2, 3, 6].find((h) => h * HOUR * scale >= 46) ?? 12;
  const hours: number[] = [];
  let ticks = '';
  // From the next whole hour on the clock, which in some places isn't a whole hour in London.
  for (let h = floorMinute(from) + ((60 - (minuteOfDay(from) % 60)) % 60) * MIN; h <= to; h += HOUR) {
    const big = Math.floor(minuteOfDay(h) / 60) % step === 0;
    ticks += bar(x(h), TOP_BASE - (big ? 7 : 4), 1, big ? 7 : 4);
    if (big && Math.abs(x(h) - zero) > 20 && x(h) > 14 && x(h) < wide - 14) hours.push(h);
  }
  const next = marks.find((m) => m.at > now && m.kind !== 'heads');
  const late = marks.filter((m) => m.at <= now && m.kind === 'main').length;
  const says = [`The next ${ahead / HOUR} hours`, `${marks.filter((m) => m.at > now && (m.kind === 'main' || m.kind === 'timer')).length} to ring`, late ? `${late} missed` : '', next ? `next ${sayThen(next.at, now, s)}` : ''].filter(Boolean).join(', ');
  return (
    <Pressable
      testID="tape"
      role="img"
      aria-label={says}
      tabIndex={-1}
      onLayout={(e) => setWide(e.nativeEvent.layout.width)}
      onPress={(e) => {
        // A browser's click only knows where it was on the page.
        const at = WEB ? (e.nativeEvent as unknown as MouseEvent).clientX - (e.currentTarget as unknown as HTMLElement).getBoundingClientRect().left : e.nativeEvent.locationX;
        const near = marks.reduce<Mark | null>((best, m) => (m.kind !== 'nag' && Math.abs(x(m.at) - at) < Math.abs(best ? x(best.at) - at : 26) ? m : best), null);
        if (near) onPick(near);
      }}
      style={[styles.top, { borderColor: t.color.line }]}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width={wide} height={TOP_TALL} aria-hidden>
          <Path d={quiet.map((q) => hatch(x(q.from), x(q.to), TOP_BASE)).join('')} stroke={t.color.edge} strokeWidth={1.2} />
          <Path d={ticks} fill={t.color.quiet} />
          <Path d={bugged} fill={t.color.late} opacity={0.6} />
          <Path d={missed} stroke={t.color.late} strokeWidth={2.6} />
          <Path d={warn} fill={t.color.quiet} />
          <Path d={after} fill={t.color.fill} opacity={0.75} />
          <Path d={soon} fill={t.color.fill} />
          <Rect x={zero - Math.max(1, t.stripe / 2)} y={0} width={Math.max(2, t.stripe)} height={TOP_TALL} fill={t.color.stripe} />
        </Svg>
        {hours.map((h) => <Hour key={h} at={h} x={x(h)} y={TOP_BASE + 2} />)}
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ in an editor */

const PX_HOUR = 72;
const PX = PX_HOUR / HOUR;
const TILE = 6 * HOUR;
const TALL = 84;
const BASE = 62;
const SPREAD = 2;

/** Six hours of it. Only these are ever drawn, and only when they come near. */
const Tile = memo(function Tile({ from, origin, others, now, t }: { from: number; origin: number; others: readonly Mark[]; now: number; t: Theme }) {
  const s = useSettings();
  const w = TILE * PX;
  const x = (at: number) => (at - from) * PX;
  let ticks = '';
  let strong = '';
  const hours: number[] = [];
  let midnight: number | null = null;
  for (let at = from; at < from + TILE; at += 5 * MIN) {
    const m = minuteOfDay(at);
    const h = m % 60 === 0 ? 13 : m % 30 === 0 ? 9 : m % 15 === 0 ? 6 : 3;
    if (h === 13) {
      strong += bar(x(at), BASE - h, 1.2, h);
      hours.push(at);
    } else ticks += bar(x(at), BASE - h, 1, h);
    if (m === 0) midnight = at;
  }
  const quiet = quietIn(s, from, from + TILE).map((q) => hatch(x(q.from), x(q.to), BASE)).join('');
  const taken = others.filter((m) => m.at >= from && m.at < from + TILE).map((m) => bar(x(m.at), 22, 2, 22)).join('');
  return (
    <View style={{ position: 'absolute', left: (from - origin) * PX, top: 0, width: w, height: TALL }}>
      <Svg width={w} height={TALL} aria-hidden>
        {now > from && <Rect x={0} y={0} width={Math.min(w, x(now))} height={BASE} fill={t.color.key} opacity={0.55} />}
        <Path d={quiet} stroke={t.color.edge} strokeWidth={1.2} />
        <Path d={ticks} fill={t.color.quiet} opacity={0.6} />
        <Path d={strong} fill={t.color.quiet} />
        <Path d={taken} fill={t.color.quiet} />
        {now > from && now < from + TILE && <Rect x={x(now) - 1} y={0} width={2} height={BASE} fill={t.color.stripe} />}
        {midnight !== null && <Rect x={x(midnight) - 0.5} y={0} width={1} height={BASE} fill={t.color.quiet} />}
      </Svg>
      {hours.map((h) => <Hour key={h} at={h} x={x(h)} y={BASE + 2} />)}
      {midnight !== null && <T size="small" weight="label" ink="quiet" maxFontSizeMultiplier={1.1} numberOfLines={1} style={[styles.day, { left: x(midnight) + 6 }]}>{DAY_NAMES[parts(midnight).dow]}</T>}
    </View>
  );
});

export interface RulerProps {
  /** Under the needle. */
  at: number;
  onChange: (at: number) => void;
  /** Every step of the way, for the clock above it. Null once it's let go. */
  onLive: (at: number | null) => void;
  /** What else would follow, if it were set for then. */
  follow?: (at: number) => readonly Mark[];
  /** Not on the tape as something else: it's the one being set. */
  id?: string;
  /** It's about the past, so that's where it stops. */
  past?: boolean;
}

/** Set for another season, it starts again from there: a tape a year long would be drawn too far out to be exact. */
export function Ruler(props: RulerProps) {
  const [near, setNear] = useState(props.at);
  if (Math.abs(props.at - near) > 14 * DAY) setNear(props.at);
  return <Hours key={near} {...props} />;
}

/** The hours slide; the needle stays. Everything to the right of it is what you'd be in for. */
function Hours({ at, onChange, onLive, follow, id, past }: RulerProps) {
  const t = useTheme();
  const s = useSettings();
  const now = useNow();
  const screen = useWindowDimensions().width;
  const [wide, setWide] = useState(Math.min(screen, 460));
  const needle = Math.round(wide * 0.34);
  const box = useRef<HostInstance>(null);
  const [origin] = useState(() => Math.floor(at / HOUR) * HOUR);
  /** The time under the needle, counted from `origin` so the numbers stay small enough to be exact. */
  const pos = useSharedValue(at - origin);
  const from = useSharedValue(0);
  const down = useSharedValue(0);
  const moved = useSharedValue(0);
  const busy = useSharedValue(false);
  const [mid, setMid] = useState(() => Math.floor(at / TILE));
  const ms = t.motion.ms(220);
  const lo = past ? -Infinity : snapTime(now + 2.5 * MIN);
  const hi = past ? now : Infinity;

  // Moved by something else: the clock, the days, what was typed.
  const last = useRef(at);
  useEffect(() => {
    if (last.current === at) return;
    const jump = Math.abs(at - last.current);
    last.current = at;
    const to = at - origin;
    if (!ms || jump > DAY) {
      setMid(Math.floor(at / TILE));
      pos.set(to);
    } else pos.set(withTiming(to, { duration: ms, easing: Easing.out(Easing.cubic) }));
  }, [at, origin, ms, pos]);

  const clamp = useCallback((x: number) => Math.min(hi, Math.max(at < lo ? Math.min(at, lo) : lo, x)), [hi, lo, at]);
  const live = useRef(onLive);
  const change = useRef(onChange);
  const felt = useRef(0);
  useEffect(() => {
    live.current = onLive;
    change.current = onChange;
  });
  const step = useCallback((offset: number, tile: number, held: boolean) => {
    setMid(tile);
    if (!held) return;
    // Flung, the lines go by faster than a finger can feel them one by one.
    if (Date.now() - felt.current > 55) {
      felt.current = Date.now();
      feel('tick');
    }
    live.current(clamp(snapTime(origin + offset)));
  }, [origin, clamp]);
  useAnimatedReaction(
    () => Math.round(pos.get() / (5 * MIN)),
    (n, was) => {
      if (was === null || n === was) return;
      const offset = n * 5 * MIN;
      scheduleOnRN(step, offset, Math.floor((origin + offset) / TILE), busy.get());
    },
  );
  const land = useCallback((offset: number) => {
    const to = clamp(snapTime(origin + offset));
    last.current = to;
    pos.set(ms ? withTiming(to - origin, { duration: Math.min(420, Math.max(ms * 0.6, Math.abs(to - origin - offset) * PX)), easing: Easing.out(Easing.cubic) }) : to - origin);
    live.current(null);
    change.current(to);
  }, [origin, clamp, pos, ms]);

  const pan = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-14, 14],
    // From where the finger came down, not from where it was sure: what you hold stays under it.
    onBegin: (e) => {
      'worklet';
      from.set(pos.get());
      down.set(e.absoluteX);
    },
    onActivate: () => {
      'worklet';
      busy.set(true);
    },
    onUpdate: (e) => {
      'worklet';
      moved.set(Date.now());
      pos.set(from.get() - (e.absoluteX - down.get()) / PX);
    },
    onDeactivate: (e) => {
      'worklet';
      busy.set(false);
      // A flick carries on a little way, and lands on a line. One that had stopped stays where it stopped.
      const speed = Date.now() - moved.get() > 90 ? 0 : e.velocityX;
      scheduleOnRN(land, pos.get() - (speed * 0.16) / PX);
    },
  });
  const tap = useTapGesture({
    maxDistance: 8,
    onDeactivate: (e) => {
      'worklet';
      scheduleOnRN(land, pos.get() + (e.x - needle) / PX);
    },
  });
  const gesture = useSimultaneousGestures(pan, tap);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: needle - pos.get() * PX }] }));

  const tiles = Array.from({ length: SPREAD * 2 + 1 }, (_, i) => (mid - SPREAD + i) * TILE);
  const doc = use((x) => x.doc);
  // Worked out after the page has answered: it's a long list for some people, and only a hint.
  const first = useDeferredValue(tiles[0]);
  const others = useMemo(
    () => marksIn({ reminders: doc.reminders.filter((r) => r.id !== id), timers: doc.timers }, s, Math.max(now, first), first + TILE * (SPREAD * 2 + 1), true).filter((m) => m.kind === 'main' || m.kind === 'timer'),
    [doc.reminders, doc.timers, s, id, first, now],
  );
  const trail = useMemo(() => (follow ? follow(at) : []), [follow, at]);
  let ring = '';
  let nags = '';
  let heads = '';
  for (const m of trail) {
    const x = (m.at - at) * PX;
    if (x > wide - needle + 4 || x < -needle - 4) continue;
    if (m.kind === 'nag') nags += bar(needle + x, BASE - 24, 2, 24);
    else if (m.kind === 'heads') heads += bar(needle + x, BASE - 34, 2, 34);
    else ring += bar(needle + x, 10, 4, BASE - 10);
  }

  const nudge = (min: number) => {
    const to = clamp(snapTime(at + min * MIN));
    if (to !== at) onChange(to);
  };
  const keys = useRef(nudge);
  useEffect(() => {
    keys.current = nudge;
  });
  useEffect(() => {
    if (!WEB) return undefined;
    const el = box.current as unknown as HTMLElement | null;
    const down = (e: KeyboardEvent) => {
      const by = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 60, PageDown: -60 }[e.key];
      if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      keys.current(e.shiftKey ? by * 3 : by);
    };
    el?.addEventListener('keydown', down);
    return () => el?.removeEventListener('keydown', down);
  }, []);
  const c = clockParts(minuteOfDay(at), s);
  const says = `${/^To/.exec(sayDay(at, now, s)) ? sayDay(at, now, s) : sayDate(at, now, s)} ${c.digits} ${c.suffix}`.trim();

  return (
    <GestureDetector gesture={gesture} touchAction="pan-y">
      <View
        ref={box}
        testID="ruler"
        role="slider"
        tabIndex={0}
        aria-label="Slide to set the time"
        aria-valuetext={says}
        aria-valuemin={0}
        aria-valuemax={1439}
        aria-valuenow={minuteOfDay(at)}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 5 : -5)}
        onLayout={(e) => setWide(e.nativeEvent.layout.width)}
        style={[styles.ruler, { backgroundColor: t.color.ground, borderColor: t.color.edge }]}
      >
        <Animated.View style={[styles.slide, slide]} pointerEvents="none">
          {tiles.map((x) => <Tile key={x} from={x} origin={origin} others={others} now={now} t={t} />)}
        </Animated.View>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={wide} height={TALL} aria-hidden>
            <Path d={heads} fill={t.color.quiet} />
            <Path d={nags} fill={t.color.fill} />
            <Path d={ring} fill={t.color.fill} />
            <Path d={`M${needle - 7} 0h14l-7 10z`} fill={t.color.text} />
            {!ring && <Rect x={needle - 1} y={8} width={2} height={BASE - 8} fill={t.color.text} />}
          </Svg>
        </View>
      </View>
    </GestureDetector>
  );
}

/** What a reminder would do around `at`. */
export const following = (r: Reminder, s: Parameters<typeof marksOf>[1], at: number): Mark[] => marksOf(r, s, at - 4 * HOUR, at + 10 * HOUR, 160);

const styles = StyleSheet.create({
  top: { height: TOP_TALL + 1, borderTopWidth: 1, overflow: 'hidden' },
  hour: { position: 'absolute', width: 48, alignItems: 'center' },
  hourText: { fontSize: 14, lineHeight: 16 },
  hourSuffix: { fontSize: 9.5, lineHeight: 16 },
  day: { position: 'absolute', top: 3, fontSize: 13, lineHeight: 15 },
  ruler: { height: TALL + 2, borderTopWidth: 1, borderBottomWidth: 1, overflow: 'hidden', ...(WEB ? { cursor: 'ew-resize', userSelect: 'none' } as object : {}) },
  slide: { position: 'absolute', left: 0, top: 0, height: TALL, width: 1 },
});
