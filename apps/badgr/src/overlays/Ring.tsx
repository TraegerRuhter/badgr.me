/** It's going off. One thing, big, with every way to answer it in reach of a thumb. */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { alertText, appRules, clockParts, minuteOfDay, mood, nextAlert, ringOrder, ringRules, sayAway, sayDuration, sayNext } from '@alarmed/core';
import { feel } from '../device/feel';
import { useModal } from '../device/modal';
import { stop } from '../device/sound';
import { done, freshLines, moreTime, playPause, quiet, snooze } from '../state/do';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { open, useUi } from '../state/ui';
import { heldSound, letItSound, notNow } from '../state/watch';
import { Badger } from '../ui/Badger';
import { Foot, Key, Strip } from '../ui/kit';
import { SnoozeGrid } from '../ui/Snooze';
import { T, useFlat, useTheme, useWide } from '../ui/theme';

export function Ring() {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const ringing = useUi((u) => u.ringing);
  const now = useNow();
  const wide = useWide();
  const flat = useFlat();
  const { width } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const [left, right] = wide ? [0, 0] : [inset.left, inset.right];
  const box = useRef<HostInstance>(null);
  const order = ringOrder(ringing, doc, s);
  const a = order[0];
  const rules = ringRules(s);
  const still = t.motion.still;
  const shake = useSharedValue(0);
  /** What's left for the face, between the time and the words. */
  const [room, setRoom] = useState(210);
  const id = a?.key;
  useEffect(() => {
    if (still || !id) return;
    // Shakes its head for a moment, then again every few seconds. A steady wobble would be unbearable.
    shake.set(withRepeat(withDelay(1_600, withSequence(...[-7, 7, -5, 5, 0].map((d) => withTiming(d, { duration: 70 })))), -1));
    return () => cancelAnimation(shake);
  }, [still, id, shake]);
  const head = useAnimatedStyle(() => ({ transform: [{ rotate: `${shake.get()}deg` }] }));
  useModal(box, true, () => rules.canDismiss && a && notNow(a.itemId));
  if (!a) return null;

  const r = doc.reminders.find((x) => x.id === a.itemId);
  const timer = doc.timers.find((x) => x.id === a.itemId);
  const text = alertText(a, doc, s, freshLines());
  /** What happens if you do nothing. */
  const next = r ? nextAlert(r, s, Math.max(now, a.at)) : null;
  const level = a.level;
  const cross = mood(level) >= 3 || r?.priority === 3;
  const face = cross ? t.color.late : t.color.fill;
  const ink = cross ? t.color.onLate : t.color.onFill;
  const c = clockParts(minuteOfDay(a.due), s);
  const big = Math.min(t.type.huge * 1.7, 96, width * 0.21);
  const answer = (f: () => void) => () => {
    stop();
    f();
  };
  return (
    <View ref={box} role="alertdialog" aria-modal aria-label={`${text.title}. ${text.body}`} style={[StyleSheet.absoluteFill, styles.all, { backgroundColor: t.color.ground }]} onPointerDown={heldSound() ? letItSound : undefined}>
      <View style={[styles.max, wide && styles.card, flat && styles.flat]}>
        <View style={[styles.poster, { backgroundColor: face, paddingTop: inset.top + 16, paddingLeft: 22 + left, paddingRight: flat ? 22 : 22 + right }]}>
          <View style={styles.top}>
            <T weight="digits" size="huge" color={ink} numberOfLines={1} style={{ fontSize: big, lineHeight: big, flexShrink: 0 }}>{c.digits}<T weight="digits" size="title" color={ink}>{c.suffix ? ` ${c.suffix}` : ''}</T></T>
            <View style={styles.right}>
              {order.length > 1 && <T weight="label" color={ink}>1 of {order.length}</T>}
              {next && <T size="head" weight="label" color={ink} style={styles.ends}>{sayNext(next, now, s)}</T>}
              {now - a.due >= 60_000 && <T size="small" weight="strong" color={ink}>{sayAway(a.due, now)}</T>}
            </View>
          </View>
          <View style={styles.middle} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
            {t.face && room > 56 && <Animated.View style={head}><Badger size={Math.min(230, room - 10)} level={level} /></Animated.View>}
          </View>
          <ScrollView tabIndex={0} style={styles.words} contentContainerStyle={{ gap: 4 }}>
            <T weight="label" size="huge" color={ink} role="heading" aria-level={1} style={{ fontSize: t.type.huge * 0.82, lineHeight: t.type.huge * 0.9 }}>{text.title}</T>
            <T size="head" weight="strong" color={ink}>{text.body}</T>
            {heldSound() && <T size="small" weight="strong" color={ink}>Your browser is holding the sound back. Tap anywhere to hear it.</T>}
          </ScrollView>
        </View>
        <View style={[flat ? styles.half : { paddingLeft: left }, { paddingRight: right }]}>
        <View style={[styles.keys, flat && styles.tight]}>
          {r && <SnoozeGrid key={r.id} r={r} onPick={(at, usual) => answer(() => snooze([r.id], usual ? undefined : at))()} />}
          {timer && (
            <Strip>
              <Key label={`+${sayDuration(appRules(s).plusMs / 60_000)}`} onPress={answer(() => moreTime(timer.id))} style={styles.big} size="head" />
              <Key label="Again" icon="reopen" onPress={answer(() => playPause(timer.id))} style={styles.big} size="head" />
            </Strip>
          )}
          {(rules.canDismiss || (r && r.notes.trim() !== '')) && (
            <Strip>
              {rules.canDismiss && <Key label="Not now" say="Not now. It stays on the list" onPress={() => notNow(a.itemId)} />}
              {r && r.notes.trim() !== '' && <Key label="Notes" icon="note" onPress={() => { notNow(a.itemId); open({ kind: 'notes', id: r.id, of: 'reminders' }); }} />}
            </Strip>
          )}
        </View>
        <Foot value={wide ? 0 : Math.max(0, inset.bottom - 10)}><View style={styles.foot}><DoneKey label={timer ? 'Stop' : 'Done'} hold={rules.holdMs} onDone={answer(() => (r ? done([r.id]) : quiet(a.itemId)))} /></View></Foot>
        </View>
      </View>
    </View>
  );
}

/** Either a plain button, or one you have to mean. */
function DoneKey({ label, hold, onDone }: { label: string; hold: number; onDone: () => void }) {
  const t = useTheme();
  const k = useSharedValue(0);
  const [down, setDown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setDown(false);
    k.set(withTiming(0, { duration: 120 }));
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const fill = useAnimatedStyle(() => ({ width: `${k.get() * 100}%` }));
  return (
    <Key
      label={hold ? `${label}. Hold for ${sayDuration(hold / 60_000)}` : label}
      tone="accent"
      testID="ring-done"
      style={styles.done}
      onPress={hold ? undefined : onDone}
      onPressIn={hold ? () => {
        setDown(true);
        feel('tick');
        k.set(withTiming(1, { duration: hold }));
        timer.current = setTimeout(() => {
          timer.current = null;
          onDone();
        }, hold);
      } : undefined}
      onPressOut={hold ? cancel : undefined}
    >
      {hold > 0 && <Animated.View style={[styles.fill, { backgroundColor: t.color.good }, fill]} />}
      <T size="title" weight="label" color={t.color.onFill}>{hold ? (down ? 'Keep holding' : `Hold for ${label.toLowerCase()}`) : label}</T>
    </Key>
  );
}

const styles = StyleSheet.create({
  all: { zIndex: 100, alignItems: 'center', justifyContent: 'center' },
  max: { flex: 1, width: '100%' },
  card: { maxWidth: 560, maxHeight: 860, overflow: 'hidden', marginVertical: 24 },
  poster: { flex: 1, paddingBottom: 18 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  right: { alignItems: 'flex-end', paddingTop: 8, flexShrink: 1 },
  ends: { textAlign: 'right' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 0 },
  words: { flexGrow: 0, flexShrink: 1 },
  keys: { padding: 16, gap: 10 },
  /** On its side: what it is on the left, what to do about it on the right. */
  flat: { flexDirection: 'row' },
  half: { width: '52%', justifyContent: 'flex-end' },
  tight: { flex: 1, padding: 10, gap: 8 },
  big: { minHeight: 56 },
  foot: { flexDirection: 'row' },
  done: { minHeight: 68, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
});
