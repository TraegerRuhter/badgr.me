/** Something open over the page: a sheet on a phone, a panel beside the list on anything wide. */
import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useKeyboard, useModal } from '../device/modal';
import { IconKey } from './kit';
import { T, useTheme, useWide } from './theme';

export interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Beside the title. */
  extra?: ReactNode;
  /** Only as tall as what's in it. */
  short?: boolean;
  /** Not on top: something else is open over it. */
  under?: boolean;
  background?: string;
}

export function Sheet({ title, onClose, children, footer, extra, short, under, background }: SheetProps) {
  const t = useTheme();
  const wide = useWide();
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboard();
  const box = useRef<HostInstance>(null);
  const y = useSharedValue(1);
  const ms = t.motion.ms(240);
  useEffect(() => {
    y.value = ms ? withTiming(0, { duration: ms }) : 0;
  }, [ms, y]);
  const drag = usePanGesture({
    activeOffsetY: 12,
    failOffsetX: [-20, 20],
    enabled: !wide,
    onUpdate: (e) => {
      'worklet';
      y.value = Math.max(0, e.translationY) / height;
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 900) scheduleOnRN(onClose);
      else y.value = withTiming(0, { duration: 160 });
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * height }] }));
  const dim = useAnimatedStyle(() => ({ opacity: 1 - y.value }));
  useModal(box, !under, onClose);

  const head = (
    <View style={[styles.head, { borderBottomColor: t.color.line }]}>
      {!wide && <View style={[styles.grab, { backgroundColor: t.color.line }]} />}
      <T size="title" weight="heavy" role="heading" aria-level={2} numberOfLines={1} style={styles.title}>{title}</T>
      {extra}
      <IconKey icon="close" label="Close" onPress={onClose} testID="close" />
    </View>
  );
  const body = (
    <>
      {wide || Platform.OS === 'web' ? <GestureDetector gesture={drag} touchAction="pan-x"><View>{head}</View></GestureDetector> : <GestureDetector gesture={drag}><View>{head}</View></GestureDetector>}
      <ScrollView
        style={short ? styles.shrink : styles.fill}
        contentContainerStyle={[styles.body, { paddingBottom: footer ? 20 : 28 + inset.bottom }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={false}
      >
        {children}
      </ScrollView>
      {footer && <View style={[styles.foot, { borderTopColor: t.color.line, paddingBottom: keyboard ? 10 : Math.max(12, inset.bottom) }]}>{footer}</View>}
    </>
  );

  if (wide) {
    return (
      <View ref={box} role="dialog" aria-label={title} aria-hidden={under || undefined} style={[styles.panel, { backgroundColor: background ?? t.color.raised, borderLeftColor: t.color.line }, under && styles.away]}>
        {body}
      </View>
    );
  }
  return (
    <View style={[StyleSheet.absoluteFill, under && Platform.OS === 'web' ? styles.away : null]} aria-hidden={under || undefined}>
      <Animated.View style={[StyleSheet.absoluteFill, dim]}>
        <Pressable accessible={false} aria-hidden tabIndex={-1} onPress={onClose} style={[StyleSheet.absoluteFill, styles.dim]} />
      </Animated.View>
      <Animated.View
        ref={box}
        role="dialog"
        aria-modal
        aria-label={title}
        style={[
          styles.sheet,
          { backgroundColor: background ?? t.color.raised, borderTopLeftRadius: t.radius.large, borderTopRightRadius: t.radius.large, bottom: keyboard, maxHeight: height - inset.top - 10 - keyboard },
          !short && { top: inset.top + 10 },
          slide,
        ]}
      >
        {body}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  dim: { backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  panel: { flex: 1, borderLeftWidth: 1 },
  away: { display: 'none' },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 8, paddingTop: 12, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 60 },
  grab: { position: 'absolute', top: 6, left: '50%', marginLeft: -18, width: 36, height: 4, borderRadius: 2 },
  title: { flex: 1 },
  body: { paddingHorizontal: 18, paddingTop: 14 },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 18, paddingTop: 10, flexDirection: 'row', gap: 10 },
});
