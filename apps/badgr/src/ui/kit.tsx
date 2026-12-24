/** The controls. Every one is at least 44 points to touch, says its name, and shows its value. */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type GestureResponderEvent, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { feel } from '../device/feel';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { T, textStyle, useTheme, type Size, type Weight } from './theme';

const WEB = Platform.OS === 'web';

export const HIT = 44;

type KeyTone = 'key' | 'plain' | 'accent' | 'late' | 'ghost';

export interface KeyProps {
  label: string;
  /** What VoiceOver says, when the label alone is too short to make sense. */
  say?: string;
  icon?: IconName;
  onPress?: (e: GestureResponderEvent) => void;
  onLongPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  tone?: KeyTone;
  on?: boolean;
  disabled?: boolean;
  /** Icon over a small label. */
  stacked?: boolean;
  hideLabel?: boolean;
  size?: Size;
  weight?: Weight;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  role?: 'button' | 'radio' | 'tab' | 'checkbox' | 'link';
  expanded?: boolean;
  quietTap?: boolean;
  testID?: string;
}

/** A key: something you press. */
export function Key({
  label, say, icon, onPress, onLongPress, onPressIn, onPressOut, tone = 'key', on, disabled, stacked, hideLabel, size = 'body', weight = 'strong', style, children, role = 'button', expanded, quietTap, testID,
}: KeyProps) {
  const t = useTheme();
  const c = t.color;
  const [over, setOver] = useState(false);
  const lit = on === true;
  const ink = tone === 'accent' ? c.onFill : tone === 'late' ? c.late : lit ? c.ground : c.text;
  const face = tone === 'accent' ? c.fill : lit ? c.text : tone === 'plain' || tone === 'ghost' ? 'transparent' : c.key;
  return (
    <Pressable
      testID={testID}
      role={role}
      aria-label={say ?? label}
      aria-disabled={disabled || undefined}
      aria-checked={role === 'radio' || role === 'checkbox' ? lit : undefined}
      aria-selected={role === 'tab' ? lit : undefined}
      aria-pressed={role === 'button' && on !== undefined ? lit : undefined}
      aria-expanded={expanded}
      disabled={disabled}
      onHoverIn={() => setOver(true)}
      onHoverOut={() => setOver(false)}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onLongPress={onLongPress}
      onPress={(e) => {
        if (!quietTap) feel('tap');
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.key,
        { backgroundColor: face, borderRadius: t.radius.medium, opacity: disabled ? 0.4 : 1 },
        tone === 'ghost' && { borderWidth: 1.5, borderColor: c.line },
        stacked && styles.stacked,
        over && !pressed && !disabled && { opacity: 0.86 },
        pressed && { opacity: 0.7, transform: t.motion.still ? [] : [{ scale: 0.97 }] },
        style,
      ]}
    >
      {children ?? (
        <>
          {icon && <Icon name={icon} size={stacked ? 21 : Math.round(t.type.body * 1.3)} color={ink} />}
          {!hideLabel && (
            <T size={stacked ? 'small' : size} weight={weight} color={ink} numberOfLines={1} center>
              {label}
            </T>
          )}
        </>
      )}
    </Pressable>
  );
}

/** Just an icon, with room to hit it. */
export function IconKey({ icon, label, onPress, color, size = 22, disabled, on, expanded, testID }: { icon: IconName; label: string; onPress: () => void; color?: string; size?: number; disabled?: boolean; on?: boolean; expanded?: boolean; testID?: string }) {
  const t = useTheme();
  return (
    <Key label={label} onPress={onPress} tone="plain" disabled={disabled} style={styles.iconKey} expanded={expanded} testID={testID}>
      <Icon name={icon} size={size} color={color ?? (on ? t.color.accent : t.color.text)} solid={on} />
    </Key>
  );
}

/** Press and hold to keep going, faster and faster. */
export function useHold(act: () => void): { onPressIn: () => void; onPressOut: () => void; onPress: () => void } {
  const latest = useRef(act);
  useEffect(() => {
    latest.current = act;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return {
    onPressIn: () => {
      stop();
      held.current = false;
      let gap = 160;
      const again = () => {
        held.current = true;
        latest.current();
        feel('tick');
        gap = Math.max(45, gap * 0.88);
        timer.current = setTimeout(again, gap);
      };
      timer.current = setTimeout(again, 420);
    },
    onPressOut: stop,
    // Letting go after a hold isn't one more press.
    onPress: () => {
      if (!held.current) latest.current();
      held.current = false;
    },
  };
}

/** − value +. Hold to repeat; tap the value to type one. */
export function Stepper({ label, value, onStep, atMin, atMax, typed, onType, live, hint, wide }: {
  label: string;
  value: string;
  onStep: (dir: 1 | -1) => void;
  atMin?: boolean;
  atMax?: boolean;
  /** What to put in the box when the value is tapped. Absent = can't be typed. */
  typed?: string;
  onType?: (text: string) => void;
  /** Counts as you type. In an editor on a phone, pressing Save doesn't leave the box first. */
  live?: boolean;
  hint?: string;
  wide?: boolean;
}) {
  const t = useTheme();
  const [text, setText] = useState<string | null>(null);
  const less = useHold(() => !atMin && onStep(-1));
  const more = useHold(() => !atMax && onStep(1));
  const finish = () => {
    if (text !== null && text.trim() && (live || text !== typed)) onType?.(text);
    setText(null);
  };
  return (
    <View role="group" aria-label={label} style={[styles.stepper, { backgroundColor: t.color.key, borderRadius: t.radius.medium }, wide && { alignSelf: 'stretch' }]}>
      <Key label={`${label}: less`} hideLabel tone="plain" disabled={atMin} {...less} style={styles.stepKey}>
        <T size="title" weight="strong" ink={atMin ? 'quiet' : 'text'}>−</T>
      </Key>
      {text !== null ? (
        <TextInput
          autoFocus
          selectTextOnFocus
          value={text}
          onChangeText={(x) => {
            setText(x);
            if (live && x.trim()) onType?.(x);
          }}
          onBlur={finish}
          onSubmitEditing={finish}
          keyboardType="numbers-and-punctuation"
          aria-label={label}
          placeholder={hint}
          placeholderTextColor={t.color.quiet}
          style={[textStyle(t, 'body', 'strong'), styles.stepValue, { color: t.color.text, fontSize: Math.max(16, t.type.body), textAlign: 'center', minWidth: 64, outlineWidth: 0 }]}
        />
      ) : (
        <Pressable
          role={onType ? 'button' : undefined}
          aria-label={`${label}: ${value}${onType ? '. Type a value' : ''}`}
          disabled={!onType}
          onPress={() => setText(typed ?? '')}
          style={[styles.stepValue, wide && { flex: 1 }]}
        >
          <T weight="strong" center aria-live="polite" numberOfLines={1}>{value}</T>
        </Pressable>
      )}
      <Key label={`${label}: more`} hideLabel tone="plain" disabled={atMax} {...more} style={styles.stepKey}>
        <T size="title" weight="strong" ink={atMax ? 'quiet' : 'text'}>+</T>
      </Key>
    </View>
  );
}

export function Switch({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const t = useTheme();
  const x = useSharedValue(value ? 1 : 0);
  const ms = t.motion.ms(150);
  useEffect(() => {
    x.set(ms ? withTiming(value ? 1 : 0, { duration: ms }) : value ? 1 : 0);
  }, [value, ms, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * 20 }] }));
  return (
    <Pressable
      role="switch"
      aria-label={label}
      aria-checked={value}
      disabled={disabled}
      onPress={() => {
        feel('tick');
        onChange(!value);
      }}
      hitSlop={8}
      style={[styles.switch, { backgroundColor: value ? t.color.accent : t.color.key, borderColor: value ? t.color.accent : t.color.quiet, opacity: disabled ? 0.4 : 1 }]}
    >
      <Animated.View style={[styles.thumb, { backgroundColor: value ? t.color.onAccent : t.color.quiet }, thumb]} />
    </Pressable>
  );
}

export interface Option<V extends string | number> {
  value: V;
  label: string;
  say?: string;
  icon?: IconName;
  color?: string;
}

/** Two to four short choices, side by side, all the same width. */
export function Segments<V extends string | number>({ label, options, value, onChange, columns }: { label: string; options: readonly Option<V>[]; value: V; onChange: (v: V) => void; columns?: number }) {
  const t = useTheme();
  const cols = columns ?? options.length;
  return (
    <View role="radiogroup" aria-label={label} style={styles.grid}>
      {options.map((o) => (
        <View key={String(o.value)} style={{ width: `${100 / cols}%`, padding: 3 }}>
          <Key label={o.label} say={o.say} icon={o.icon} role="radio" on={o.value === value} onPress={() => onChange(o.value)} size="small" style={{ borderRadius: t.radius.medium, paddingHorizontal: 6 }} />
        </View>
      ))}
    </View>
  );
}

/** Choices that wrap. One, or as many as you like. */
export function Chips<V extends string | number>({ label, options, value, onChange, many }: { label: string; options: readonly Option<V>[]; value: readonly V[] | V | null; onChange: (v: V) => void; many?: boolean }) {
  const t = useTheme();
  const has = (v: V) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View role={many ? 'group' : 'radiogroup'} aria-label={label} style={styles.chips}>
      {options.map((o) => (
        <Key key={String(o.value)} label={o.label} say={o.say} role={many ? 'checkbox' : 'radio'} on={has(o.value)} onPress={() => onChange(o.value)} size="small" style={styles.chip}>
          {o.color && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: o.color }} />}
          {o.icon && <Icon name={o.icon} size={17} color={has(o.value) ? t.color.ground : t.color.text} />}
          <T size="small" weight="strong" color={has(o.value) ? t.color.ground : t.color.text}>{o.label}</T>
        </Key>
      ))}
    </View>
  );
}

/** Keeps the field you're typing in above the keyboard: a sheet tells its fields how to call for help. */
export const FocusCtx = createContext<((e: { target: unknown }) => void) | null>(null);

export function Field({ label, style, big, onFocus, ...rest }: TextInputProps & { label: string; big?: boolean }) {
  // A long title wraps and pushes the rest down, instead of sliding off sideways. Phones do that by
  // themselves, and `numberOfLines` would stop them; a browser has to be told its height.
  const [tall, setTall] = useState(0);
  const t = useTheme();
  const tell = useContext(FocusCtx);
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      aria-label={label}
      placeholderTextColor={t.color.quiet}
      selectionColor={t.color.accent}
      keyboardAppearance={t.color.dark ? 'dark' : 'light'}
      allowFontScaling={t.followPhone}
      {...rest}
      {...(big ? { multiline: true, submitBehavior: 'blurAndSubmit' as const, blurOnSubmit: true, scrollEnabled: false } : {})}
      {...(big && WEB ? { numberOfLines: 1, onContentSizeChange: (e) => setTall(e.nativeEvent.contentSize.height) } : {})}
      onFocus={(e) => {
        setFocus(true);
        tell?.(e as never);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocus(false);
        rest.onBlur?.(e);
      }}
      style={[
        textStyle(t, big ? 'title' : 'body', big ? 'heavy' : 'text'),
        // Under 16, iPhones zoom the whole page in when you tap a field.
        { color: t.color.text, fontSize: Math.max(16, big ? t.type.title : t.type.body), lineHeight: undefined, minHeight: HIT, paddingVertical: 10, outlineWidth: 0 },
        big ? { paddingHorizontal: 0, lineHeight: Math.round(t.type.title * 1.18), ...(WEB ? { height: Math.max(HIT, tall), resize: 'none' } : {}) } as object : { paddingHorizontal: 14, backgroundColor: t.color.key, borderRadius: t.radius.medium, borderWidth: 1.5, borderColor: focus ? t.color.accent : 'transparent' },
        rest.multiline && !big && { minHeight: 96, textAlignVertical: 'top' },
        style,
      ]}
    />
  );
}

/** Opens and closes without the page jumping. Closed content isn't there at all. */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const t = useTheme();
  const ms = t.motion.still ? 0 : t.motion.ms(170);
  const [shown, setShown] = useState(open);
  const [tall, setTall] = useState(0);
  if (open && !shown) setShown(true);
  const h = useSharedValue(open ? -1 : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    if (!ms) {
      h.set(open ? -1 : 0);
      if (open) return undefined;
      const id = setTimeout(() => setShown(false), 0);
      return () => clearTimeout(id);
    }
    if (!open) {
      h.set(tall);
      h.set(withTiming(0, { duration: ms }));
      const id = setTimeout(() => setShown(false), ms + 20);
      return () => clearTimeout(id);
    }
    return undefined;
    // `tall` is read, not watched: a measurement must not restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ms]);
  useEffect(() => {
    if (!open || !tall || !ms || h.get() === -1) return;
    h.set(withTiming(tall, { duration: ms }));
    const id = setTimeout(() => h.set(-1), ms + 40);
    return () => clearTimeout(id);
  }, [open, tall, ms, h]);
  const style = useAnimatedStyle(() => (h.get() === -1 ? { height: 'auto', overflow: 'visible' } : { height: h.get(), overflow: 'hidden' }));
  if (!shown && !open) return null;
  return (
    <Animated.View style={style}>
      <View onLayout={(e) => setTall(e.nativeEvent.layout.height)} style={styles.foldBody}>{children}</View>
    </Animated.View>
  );
}

export const Line = ({ inset = 0 }: { inset?: number }) => {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, minHeight: WEB ? 1 : undefined, backgroundColor: t.color.line, marginLeft: inset }} />;
};

export function useSpring(): (to: number) => number {
  const t = useTheme();
  const { bounce, still } = t.motion;
  const ms = t.motion.ms(260);
  return (to: number) => {
    'worklet';
    return still || !ms ? withTiming(to, { duration: Math.min(ms, 120) }) : withSpring(to, { duration: ms, dampingRatio: 1 - bounce * 0.8 });
  };
}

const styles = StyleSheet.create({
  key: { minHeight: HIT, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  stacked: { flexDirection: 'column', gap: 3, paddingHorizontal: 2, minHeight: 54 },
  iconKey: { width: HIT, height: HIT, paddingHorizontal: 0, paddingVertical: 0 },
  stepper: { flexDirection: 'row', alignItems: 'center', minHeight: HIT },
  stepKey: { width: 46, paddingHorizontal: 0 },
  stepValue: { minWidth: 76, minHeight: HIT, paddingHorizontal: 4, justifyContent: 'center' },
  switch: { width: 52, height: 32, borderRadius: 16, borderWidth: 1.5, paddingHorizontal: 3, justifyContent: 'center' },
  thumb: { width: 23, height: 23, borderRadius: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, borderRadius: 22 },
  foldBody: { position: 'relative' },
});
