/** It's going off. One thing, big, with every way to answer it in reach of a thumb. */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { alertText, appRules, clockParts, minuteOfDay, mood, ringOrder, ringRules, sayAway, sayDuration } from '@alarmed/core';
import { feel } from '../device/feel';
import { useModal } from '../device/modal';
import { stop } from '../device/sound';
import { done, freshLines, moreTime, playPause, quiet, snooze } from '../state/do';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { open, useUi } from '../state/ui';
import { heldSound, letItSound, notNow } from '../state/watch';
import { Badger } from '../ui/Badger';
import { Key } from '../ui/kit';
import { SnoozeGrid } from '../ui/Snooze';
import { T, useTheme, useWide } from '../ui/theme';

export function Ring() {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const ringing = useUi((u) => u.ringing);
  const now = useNow();
  const wide = useWide();
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const box = useRef<HostInstance>(null);
  const order = ringOrder(ringing, doc, s);
  const a = order[0];
  const rules = ringRules(s);
  const still = t.motion.still;
  const shake = useSharedValue(0);
  const id = a?.key;
  useEffect(() => {
    if (still || !id) return;
    // Shakes its head for a moment, then again every few seconds. A steady wobble would be unbearable.
    shake.value = withRepeat(withDelay(1_600, withSequence(...[-7, 7, -5, 5, 0].map((d) => withTiming(d, { duration: 70 })))), -1);
    return () => cancelAnimation(shake);
  }, [still, id, shake]);
  const head = useAnimatedStyle(() => ({ transform: [{ rotate: `${shake.value}deg` }] }));
  useModal(box, true, () => rules.canDismiss && a && notNow(a.itemId));
  if (!a) return null;

  const r = doc.reminders.find((x) => x.id === a.itemId);
  const timer = doc.timers.find((x) => x.id === a.itemId);
  const text = alertText(a, doc, s, freshLines());
  const level = a.level;
  const cross = mood(level) >= 3 || r?.priority === 3;
  const face = cross ? t.color.late : t.color.accent;
  const ink = cross ? t.color.onLate : t.color.onAccent;
  const c = clockParts(minuteOfDay(a.due), s);
  const small = height < 700;
  const answer = (f: () => void) => () => {
    stop();
    f();
  };
  return (
    <View ref={box} role="alertdialog" aria-modal aria-label={`${text.title}. ${text.body}`} style={[StyleSheet.absoluteFill, styles.all, { backgroundColor: t.color.ground }]} onPointerDown={heldSound() ? letItSound : undefined}>
      <View style={[styles.max, wide && styles.card]}>
        <View style={[styles.poster, { backgroundColor: face, paddingTop: inset.top + 16 }]}>
          <View style={styles.top}>
            <T weight="digits" size="huge" color={ink} style={{ fontSize: t.type.huge * 1.5, lineHeight: t.type.huge * 1.5 }}>{c.digits}<T weight="digits" size="title" color={ink}>{c.suffix ? ` ${c.suffix}` : ''}</T></T>
            <View style={styles.right}>
              {order.length > 1 && <T weight="heavy" color={ink}>1 of {order.length}</T>}
              {now - a.due >= 60_000 && <T size="small" weight="strong" color={ink}>{sayAway(a.due, now)}</T>}
            </View>
          </View>
          <View style={styles.middle}>
            {t.face && <Animated.View style={head}><Badger size={small ? 120 : Math.min(210, height * 0.24)} level={level} /></Animated.View>}
          </View>
          <ScrollView style={styles.words} contentContainerStyle={{ gap: 4 }}>
            <T weight="heavy" size="huge" color={ink} role="heading" aria-level={1} style={{ fontSize: t.type.huge * 0.82, lineHeight: t.type.huge * 0.9 }}>{text.title}</T>
            <T size="head" weight="strong" color={ink}>{text.body}</T>
            {heldSound() && <T size="small" weight="strong" color={ink}>Your browser is holding the sound back. Tap anywhere to hear it.</T>}
          </ScrollView>
        </View>
        <View style={[styles.keys, { paddingBottom: Math.max(16, inset.bottom + 4) }]}>
          {r && <SnoozeGrid r={r} onPick={(at, usual) => answer(() => snooze([r.id], usual ? undefined : at))()} />}
          {timer && (
            <View style={styles.row}>
              <Key label={`+${sayDuration(appRules(s).plusMs / 60_000)}`} onPress={answer(() => moreTime(timer.id))} style={styles.half} size="head" />
              <Key label="Again" icon="reopen" onPress={answer(() => playPause(timer.id))} style={styles.half} size="head" />
            </View>
          )}
          <View style={styles.row}>
            {rules.canDismiss && <Key label="Not now" say="Not now. It stays on the list" tone="ghost" onPress={() => notNow(a.itemId)} style={styles.half} />}
            {r && r.notes.trim() !== '' && <Key label="Notes" icon="note" tone="ghost" onPress={() => { notNow(a.itemId); open({ kind: 'notes', id: r.id, of: 'reminders' }); }} style={styles.half} />}
          </View>
          <DoneKey label={timer ? 'Stop' : 'Done'} hold={rules.holdMs} onDone={answer(() => (r ? done([r.id]) : quiet(a.itemId)))} />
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
    k.value = withTiming(0, { duration: 120 });
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const fill = useAnimatedStyle(() => ({ width: `${k.value * 100}%` }));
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
        k.value = withTiming(1, { duration: hold });
        timer.current = setTimeout(() => {
          timer.current = null;
          onDone();
        }, hold);
      } : undefined}
      onPressOut={hold ? cancel : undefined}
    >
      {hold > 0 && <Animated.View style={[styles.fill, { backgroundColor: t.color.good }, fill]} />}
      <T size="title" weight="heavy" color={t.color.onAccent}>{hold ? (down ? 'Keep holding' : `Hold for ${label.toLowerCase()}`) : label}</T>
    </Key>
  );
}

const styles = StyleSheet.create({
  all: { zIndex: 100, alignItems: 'center', justifyContent: 'center' },
  max: { flex: 1, width: '100%' },
  card: { maxWidth: 560, maxHeight: 860, borderRadius: 28, overflow: 'hidden', marginVertical: 24 },
  poster: { flex: 1, paddingHorizontal: 22, paddingBottom: 18 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  right: { alignItems: 'flex-end', paddingTop: 10 },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 60 },
  words: { flexGrow: 0, flexShrink: 1 },
  keys: { paddingHorizontal: 16, paddingTop: 14, gap: 12 },
  row: { flexDirection: 'row', gap: 8 },
  half: { flex: 1, minHeight: 50 },
  done: { minHeight: 68, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
});
