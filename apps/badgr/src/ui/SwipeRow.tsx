/** Slide a row sideways. Nothing happens until you let go, so you can always change your mind. */
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { swipeAction, swipeReach, type SwipeAction } from '@alarmed/core';
import { feel } from '../device/feel';
import { useSettings } from '../state/store';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { Key, useSpring } from './kit';
import { T, useTheme } from './theme';

export interface RowButton {
  label: string;
  icon: IconName;
  run: () => void;
  bad?: boolean;
}
const FACE: Record<Exclude<SwipeAction, 'buttons' | 'none'>, { icon: IconName; label: string }> = {
  done: { icon: 'check', label: 'Done' },
  snooze: { icon: 'snooze', label: 'Snooze' },
  tomorrow: { icon: 'calendar', label: 'Tomorrow' },
  edit: { icon: 'pencil', label: 'Edit' },
  notes: { icon: 'note', label: 'Notes' },
  pause: { icon: 'pause', label: 'Pause' },
  delete: { icon: 'trash', label: 'Delete' },
};
const WIDE = 60;

export function SwipeRow({ children, act, buttons, disabled, only }: { children: ReactNode; act: (a: SwipeAction) => void; buttons: RowButton[]; disabled?: boolean; only?: readonly SwipeAction[] }) {
  const t = useTheme();
  const s = useSettings();
  const { width } = useWindowDimensions();
  const reach = Math.min(170, swipeReach(Math.min(width, 520), s));
  const allow = (a: SwipeAction): SwipeAction => (!only || only.includes(a) ? a : 'none');
  const right = allow(swipeAction('right', s));
  const left = allow(swipeAction('left', s));
  const x = useSharedValue(0);
  const base = useSharedValue(0);
  const past = useSharedValue(false);
  const [open, setOpen] = useState(false);
  const spring = useSpring();
  const full = buttons.length * WIDE + 8;
  const off = disabled || (right === 'none' && left === 'none');

  const settle = (to: number) => {
    base.set(to);
    x.set(spring(to));
    setOpen(to !== 0);
  };
  const letGo = (dir: 'left' | 'right') => {
    const a = dir === 'right' ? right : left;
    if (a === 'buttons') {
      settle(dir === 'right' ? full : -full);
      return;
    }
    settle(0);
    if (a !== 'none') act(a);
  };
  if (disabled && open) setOpen(false);
  useEffect(() => {
    if (!disabled) return;
    base.set(0);
    x.set(0);
  }, [disabled, base, x]);

  const pan = usePanGesture({
    enabled: !off,
    activeOffsetX: [-14, 14],
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      'worklet';
      let to = base.get() + e.translationX;
      if ((to > 0 && right === 'none') || (to < 0 && left === 'none')) to *= 0.15;
      // Past the point there's nothing more to pull out, so it starts to resist.
      const most = Math.max(reach * 1.5, full);
      if (Math.abs(to) > most) to = Math.sign(to) * (most + (Math.abs(to) - most) * 0.2);
      x.set(to);
      const now = base.get() === 0 && Math.abs(to) >= reach;
      if (now !== past.get()) {
        past.set(now);
        if (now) scheduleOnRN(feel, 'tick');
      }
    },
    onDeactivate: (e) => {
      'worklet';
      past.set(false);
      const from = base.get();
      const to = from + e.translationX;
      if (from !== 0) scheduleOnRN(settle, Math.abs(to) > full * 0.6 && Math.sign(to) === Math.sign(from) ? from : 0);
      else if (to >= reach && right !== 'none') scheduleOnRN(letGo, 'right');
      else if (to <= -reach && left !== 'none') scheduleOnRN(letGo, 'left');
      else scheduleOnRN(settle, 0);
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const showRight = useAnimatedStyle(() => ({ opacity: x.get() > 1 ? 1 : 0 }));
  const showLeft = useAnimatedStyle(() => ({ opacity: x.get() < -1 ? 1 : 0 }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: past.get() ? 1.15 : 1 }] }));

  if (off) return <View>{children}</View>;
  const under = (a: SwipeAction, side: 'left' | 'right') => {
    if (a === 'none') return null;
    if (a === 'buttons') {
      return (
        <View style={[styles.buttons, side === 'right' ? { left: 4 } : { right: 4 }]} aria-hidden={!open}>
          {open && buttons.map((b) => (
            <Key key={b.label} label={b.label} stacked onPress={() => { settle(0); b.run(); }} tone={b.bad ? 'late' : 'key'} icon={b.icon} style={{ width: WIDE - 4 }} />
          ))}
        </View>
      );
    }
    const f = FACE[a];
    const color = a === 'done' ? t.color.good : a === 'delete' ? t.color.late : t.color.accent;
    return (
      <View style={[styles.hint, side === 'right' ? { left: 20 } : { right: 20 }]}>
        <Animated.View style={grow}><Icon name={f.icon} size={24} color={color} /></Animated.View>
        <T size="small" weight="strong" color={color}>{f.label}</T>
      </View>
    );
  };
  return (
    <View style={styles.box}>
      <Animated.View style={[StyleSheet.absoluteFill, showRight]} pointerEvents={open ? 'box-none' : 'none'}>{under(right, 'right')}</Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, showLeft]} pointerEvents={open ? 'box-none' : 'none'}>{under(left, 'left')}</Animated.View>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={[{ backgroundColor: t.color.ground }, slide]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}
const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  buttons: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  hint: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
