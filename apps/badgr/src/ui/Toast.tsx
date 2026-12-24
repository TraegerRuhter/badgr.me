import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hush, undoNow, useUi } from '../state/ui';
import { Icon } from './Icon';
import { Key } from './kit';
import { T, useTheme, useWide } from './theme';

/** Room to leave at the end of a page, so the last thing on it can be scrolled out from under a message. */
export const useToastRoom = (): number => (useUi((u) => u.toast !== null) ? 56 : 0);

/** One message at a time, by the thumb. Waits while you're pointing at it. */
export function Toast({ bottom }: { bottom: number }) {
  const t = useTheme();
  const wide = useWide();
  const inset = useSafeAreaInsets();
  const toast = useUi((u) => u.toast);
  const [shown, setShown] = useState(toast);
  const [hold, setHold] = useState(false);
  if (toast && toast !== shown) setShown(toast);
  // Tapped away, it can't tell us the pointer has left it. The next one mustn't wait for ever.
  if (!toast && hold) setHold(false);
  const y = useSharedValue(1);
  const ms = t.motion.ms(170);
  const gone = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (toast) {
      if (gone.current) clearTimeout(gone.current);
      y.set(ms ? withTiming(0, { duration: ms }) : 0);
    } else {
      y.set(ms ? withTiming(1, { duration: ms }) : 1);
      gone.current = setTimeout(() => setShown(null), ms);
    }
  }, [toast, ms, y]);
  useEffect(() => {
    if (!toast || hold) return;
    const id = setTimeout(() => hush(toast.id), toast.ms);
    return () => clearTimeout(id);
  }, [toast, hold]);
  const style = useAnimatedStyle(() => ({ opacity: 1 - y.get(), transform: [{ translateY: y.get() * 24 }] }));
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }, !wide && { paddingLeft: inset.left, paddingRight: inset.right }]} role="status" aria-live="polite">
      {shown && (
        <Animated.View style={[styles.max, style]} pointerEvents={toast ? 'auto' : 'none'}>
          <Pressable
            accessible={false}
            tabIndex={-1}
            onHoverIn={() => setHold(true)}
            onHoverOut={() => setHold(false)}
            onPress={() => hush(shown.id)}
            style={[styles.toast, { backgroundColor: t.color.text, borderRadius: t.radius.medium }]}
          >
            {shown.bad && <Icon name="warning" size={20} color={t.color.ground} />}
            <T weight="strong" color={t.color.ground} style={styles.text} numberOfLines={3}>{shown.text}</T>
            {shown.undoId !== null && <Key label="Undo" tone="plain" onPress={() => undoNow(shown.undoId ?? undefined)} style={styles.key}><T weight="label" color={t.color.ground} style={styles.under}>Undo</T></Key>}
            {shown.action && <Key label={shown.action.label} tone="plain" onPress={() => { hush(shown.id); shown.action?.run(); }} style={styles.key}><T weight="label" color={t.color.ground} style={styles.under}>{shown.action.label}</T></Key>}
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  max: { width: '100%', maxWidth: 720 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingRight: 6, minHeight: 54 },
  text: { flex: 1, paddingVertical: 12 },
  key: { paddingHorizontal: 12 },
  under: { textDecorationLine: 'underline' },
});
