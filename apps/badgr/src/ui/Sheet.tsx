/** Something open over the page: a sheet on a phone, a panel beside the list on anything wide. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type GestureResponderEvent, type HostInstance, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { refocus, useModal, useRoom } from '../device/modal';
import { halfWritten, onLeave } from '../state/ui';
import { FocusCtx, Foot, IconKey } from './kit';
import { ShowCtx, showAt, type Show } from './show';
import { T, useTheme, useWide } from './theme';

/** Which open thing this is, so the browser's Back leaves it the way its own × does. */
export const OverlayKey = createContext<number | null>(null);

/** True while the keyboard is up and there's little room: what isn't needed to write one steps aside. */
export const Tight = createContext(false);

export interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Asked for small while the keyboard is up: then it goes beside the title, and what you're writing gets the room. */
  footer?: ReactNode | ((small: boolean) => ReactNode);
  /** Beside the title. */
  extra?: ReactNode;
  /** Only as tall as what's in it. */
  short?: boolean;
  /** Not on top: something else is open over it. */
  under?: boolean;
  background?: string;
  /** There's something in it that would be missed. */
  half?: boolean;
}

/** Up with the keyboard, but down a moment after it: a button must not move out from under the tap that closed it. */
function useTyping(up: boolean): boolean {
  const [typing, setTyping] = useState(up);
  if (up && !typing) setTyping(true);
  useEffect(() => {
    if (up) return undefined;
    const id = setTimeout(() => setTyping(false), 250);
    return () => clearTimeout(id);
  }, [up]);
  return typing;
}

/**
 * A keyboard comes up over half the page and the sheet makes itself smaller, with the box you had
 * just touched now somewhere below its edge. This scrolls it back to where it can be seen.
 */
function useInView(up: boolean, still: boolean) {
  const page = useRef<ScrollViewInstance>(null);
  const inside = useRef<HostInstance>(null);
  const at = useRef<{ box: HostInstance | null; up: boolean; tall: number; from: number; top: number; touched: number; line: number }>({ box: null, up, tall: 0, from: 0, top: 0, touched: 0, line: 0 });
  const bring = useCallback((grown: boolean) => {
    const { box, up: typing } = at.current;
    if (!typing || !box) return;
    box.measureInWindow((_x, y, _w, high) => inside.current?.measureInWindow((_ix, start) => {
      const { tall, from, top, line } = at.current;
      if (!high || !tall) return;
      const AIR = 14;
      const fits = high + AIR * 2 <= tall;
      // More than fits, like a long page of notes: then it's the line that was touched, and typing on moves by itself.
      if (!fits && grown) return;
      const a = top + y - start + (fits ? 0 : Math.max(0, Math.min(high, line) - 24));
      const b = fits ? a + high : a + 48;
      const to = b + AIR > from + tall ? b + AIR - tall : a - AIR < from ? Math.max(0, a - AIR) : from;
      if (Math.abs(to - from) > 1) page.current?.scrollTo({ y: to, animated: false });
    }));
  }, []);
  useEffect(() => {
    at.current.up = up;
    if (!up) return undefined;
    const id = setTimeout(() => bring(false), 80);
    return () => clearTimeout(id);
  }, [up, bring]);
  const tell = useCallback((box: HostInstance | null) => {
    at.current.box = box;
    box?.measureInWindow((_x, y) => {
      at.current.line = at.current.touched - y;
    });
    setTimeout(() => bring(false), 80);
  }, [bring]);
  const calm = useRef(still);
  useEffect(() => {
    calm.current = still;
  }, [still]);
  const show = useCallback<Show>((head, foot) => {
    inside.current?.measureInWindow((_ix, start) => head.measureInWindow((_hx, y) => foot.measureInWindow((_x, low, _w, high) => {
      const { tall, from, top } = at.current;
      if (!tall) return;
      const to = showAt(top + y - start, top + low + high - start, from, tall);
      if (Math.abs(to - from) > 1) page.current?.scrollTo({ y: to, animated: !calm.current });
    })));
  }, []);
  const props = {
    onLayout: (e: LayoutChangeEvent) => {
      at.current.tall = e.nativeEvent.layout.height;
      bring(false);
    },
    onContentSizeChange: () => bring(true),
    onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      at.current.from = e.nativeEvent.contentOffset.y;
    },
    onTouchStart: (e: GestureResponderEvent) => {
      at.current.touched = e.nativeEvent.pageY;
    },
    scrollEventThrottle: 16,
  };
  const wrap = { ref: inside, onLayout: (e: LayoutChangeEvent) => {
    at.current.top = e.nativeEvent.layout.y;
  } };
  return { page, tell, show, props, wrap };
}

export function Sheet({ title, onClose, children, footer, extra, short, under, background, half }: SheetProps) {
  const t = useTheme();
  const wide = useWide();
  const inset = useSafeAreaInsets();
  const { height, covered: keyboard, typing: up } = useRoom();
  const typing = useTyping(up && !wide);
  const foot = typeof footer === 'function' ? footer(typing) : footer;
  /** Up beside the title, instead of along the bottom. */
  const lifted = typing && typeof footer === 'function';
  const box = useRef<HostInstance>(null);
  const me = useContext(OverlayKey);
  const leave = useRef(onClose);
  useEffect(() => {
    leave.current = onClose;
  });
  useEffect(() => (me === null ? undefined : onLeave(me, () => leave.current())), [me]);
  useEffect(() => {
    if (me === null || !half) return undefined;
    halfWritten.add(me);
    return () => void halfWritten.delete(me);
  }, [me, half]);
  const y = useSharedValue(1);
  const ms = t.motion.ms(240);
  useEffect(() => {
    y.set(ms ? withTiming(0, { duration: ms }) : 0);
  }, [ms, y]);
  const drag = usePanGesture({
    activeOffsetY: 12,
    failOffsetX: [-20, 20],
    enabled: !wide,
    onUpdate: (e) => {
      'worklet';
      y.set(Math.max(0, e.translationY) / height);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 900) scheduleOnRN(onClose);
      // Closing may only mean "one step back", and then the sheet belongs where it was.
      y.set(withTiming(0, { duration: 160 }));
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() * height }] }));
  const dim = useAnimatedStyle(() => ({ opacity: 1 - y.get() }));
  useModal(box, !under, onClose);
  const { page, tell, show, props: watch, wrap } = useInView(up, t.motion.still);
  const first = useRef(title);
  useEffect(() => {
    if (first.current === title) return;
    first.current = title;
    page.current?.scrollTo({ y: 0, animated: false });
    refocus(box);
  }, [title, page]);

  const head = (
    <View style={[styles.head, { borderBottomColor: t.color.line }, typing && styles.headSmall]}>
      {!wide && !typing && <View style={[styles.grab, { backgroundColor: t.color.line }]} />}
      <T size={typing ? 'head' : 'title'} weight="label" role="heading" aria-level={2} numberOfLines={1} style={styles.title}>{title}</T>
      {extra}
      {lifted && foot}
      <IconKey icon="close" label="Close" onPress={onClose} testID="close" />
    </View>
  );
  const body = (
    <>
      {wide || Platform.OS === 'web' ? <GestureDetector gesture={drag} touchAction="pan-x"><View>{head}</View></GestureDetector> : <GestureDetector gesture={drag}><View>{head}</View></GestureDetector>}
      <ScrollView
        ref={page}
        style={short ? styles.shrink : styles.fill}
        contentContainerStyle={[styles.body, typing && styles.bodySmall, { paddingBottom: foot && !lifted ? 20 : 28 + (keyboard ? 0 : inset.bottom) }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={false}
        {...watch}
      >
        <View {...wrap}><FocusCtx value={tell}><ShowCtx value={show}><Tight value={typing}>{children}</Tight></ShowCtx></FocusCtx></View>
      </ScrollView>
      {foot && !lifted && <Foot value={keyboard || wide ? 0 : Math.max(0, inset.bottom - 10)}><View style={[styles.foot, { borderTopColor: t.color.edge }]}>{foot}</View></Foot>}
    </>
  );

  if (wide) {
    return (
      <View ref={box} role="dialog" aria-label={title} aria-hidden={under || undefined} style={[styles.panel, { backgroundColor: background ?? t.color.raised, borderLeftColor: t.color.line, marginBottom: keyboard }, under && styles.away]}>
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
          { backgroundColor: background ?? t.color.raised, borderTopLeftRadius: t.radius.large, borderTopRightRadius: t.radius.large, borderTopWidth: t.radius.large ? 0 : 3, borderTopColor: t.color.stripe, bottom: keyboard, maxHeight: height - inset.top - 10 - keyboard, paddingLeft: inset.left, paddingRight: inset.right },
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
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 8, paddingTop: 12, paddingBottom: 6, borderBottomWidth: 1, minHeight: 58 },
  headSmall: { paddingTop: 6, paddingBottom: 4, minHeight: 54, gap: 4 },
  grab: { position: 'absolute', top: 6, left: '50%', marginLeft: -18, width: 36, height: 3 },
  title: { flex: 1 },
  body: { paddingHorizontal: 18, paddingTop: 14 },
  bodySmall: { paddingTop: 4 },
  foot: { borderTopWidth: 1, flexDirection: 'row' },
});
