/** The controls. Every one is at least 44 points to touch, says its name, and shows its value. */
import { Children, createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type GestureResponderEvent, type HostInstance, type StyleProp, type TextInputInstance, type TextInputProps, type ViewStyle, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { feel } from '../device/feel';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { ShowCtx } from './show';
import { T, textStyle, useSmall, useTheme, type Size, type Weight } from './theme';

const WEB = Platform.OS === 'web';

export const HIT = 44;

type KeyTone = 'key' | 'plain' | 'accent' | 'late';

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

/** Inside a strip a key has no edge of its own: the strip draws one frame round all of them. */
/** How many share the line. 0 = on its own. */
const InStrip = createContext(0);
/** Large text in a narrow key: as large as still fits the words we put in there. */
const most = (across: number): number => (across >= 4 ? 18 : across === 3 ? 24 : 99);

/** Along the bottom of a sheet a key is the whole bottom of the sheet, down past the phone's own bar. How tall that is, or null anywhere else. */
export const Foot = createContext<number | null>(null);

/** A key: something you press. Pressed or chosen, it flips; it never puffs up or shrinks. */
export function Key({
  label, say, icon, onPress, onLongPress, onPressIn, onPressOut, tone = 'key', on, disabled, stacked, hideLabel, size = 'body', weight = 'label', style, children, role = 'button', expanded, quietTap, testID,
}: KeyProps) {
  const t = useTheme();
  const c = t.color;
  const foot = useContext(Foot);
  const across = useContext(InStrip);
  const joined = across > 0 || foot !== null;
  const [over, setOver] = useState(false);
  const lit = on === true;
  const ink = tone === 'accent' ? c.onFill : tone === 'late' ? c.late : lit ? c.ground : c.text;
  const face = tone === 'accent' ? c.fill : lit ? c.text : 'transparent';
  const framed = !joined && !lit && (tone === 'key' || tone === 'late');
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
        { backgroundColor: face === 'transparent' && (pressed || over) && !disabled ? c.key : face, borderRadius: joined ? 0 : t.radius.medium, opacity: disabled ? 0.4 : pressed && face !== 'transparent' ? 0.8 : 1 },
        framed && { borderWidth: 1, borderColor: c.edge },
        joined && styles.joined,
        stacked && styles.stacked,
        style,
        foot !== null && { flexGrow: 1, minHeight: 62 + foot, paddingTop: 8, paddingBottom: 8 + foot },
      ]}
    >
      {children ?? (
        <>
          {icon && <Icon name={icon} size={stacked ? 21 : Math.round(t.type.body * 1.25)} color={ink} />}
          {!hideLabel && (
            stacked ? <Under label={label} color={ink} /> : <T size={size} weight={weight} color={ink} numberOfLines={1} center style={foot === null && t.type[size] * t.labelScale > most(across) && { fontSize: most(across) }}>{label}</T>
          )}
        </>
      )}
    </Pressable>
  );
}

/** The word under a picture. */
function Under({ label, color }: { label: string; color: string }) {
  const t = useTheme();
  const px = useSmall() ? 13 : Math.min(t.type.body, 16.5);
  return <T weight="label" color={color} numberOfLines={1} center style={{ fontSize: px, lineHeight: Math.round(px * 1.15) }}>{label}</T>;
}

/**
 * Keys that belong together, in one frame with a line between them: a row, or a table with `cols`.
 * `flush` runs from edge to edge of whatever it is in, with no sides.
 */
export function Strip({ children, cols, flush, label, role, style, testID }: { children: ReactNode; cols?: number; flush?: boolean; label?: string; role?: 'group' | 'radiogroup'; style?: StyleProp<ViewStyle>; testID?: string }) {
  const t = useTheme();
  const cells = Children.toArray(children);
  const across = cols ?? cells.length;
  const rows = Array.from({ length: Math.ceil(cells.length / Math.max(1, across)) }, (_, i) => cells.slice(i * across, (i + 1) * across));
  const edge = { borderColor: t.color.edge };
  return (
    <InStrip value={Math.max(1, across)}>
      <View role={role ?? (label ? 'group' : undefined)} aria-label={label} testID={testID} style={[edge, flush ? styles.flush : [styles.frame, { borderRadius: t.radius.medium }], style]}>
        {rows.map((row, y) => (
          <View key={y} style={[styles.stripRow, edge, y > 0 && { borderTopWidth: 1 }]}>
            {/* The last one takes whatever is left of its line: a table has no holes in it. */}
            {row.map((cell, x) => <View key={x} style={[styles.stripCell, { flexGrow: x === row.length - 1 ? across - x : 1, borderLeftWidth: x > 0 ? 1 : 0 }, edge]}>{cell}</View>)}
          </View>
        ))}
      </View>
    </InStrip>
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

/** Press and hold to keep going, faster and faster, until `act` says false: there's no more. */
export function useHold(act: () => unknown): { onPressIn: () => void; onPressOut: () => void; onPress: () => void } {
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
        if (latest.current() === false) return stop();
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
  const box = useRef<TextInputInstance>(null);
  const tell = useContext(FocusCtx);
  const typing = text !== null;
  // It takes the focus as it appears, before there's anything to point at.
  useEffect(() => {
    if (typing) tell?.(box.current as HostInstance | null);
  }, [typing, tell]);
  const less = useHold(() => (atMin ? false : onStep(-1)));
  const more = useHold(() => (atMax ? false : onStep(1)));
  const finish = () => {
    if (text !== null && text.trim() && (live || text !== typed)) onType?.(text);
    setText(null);
  };
  return (
    <InStrip value={1}>
    <View role="group" aria-label={label} style={[styles.stepper, { borderColor: t.color.edge, borderRadius: t.radius.medium }, wide && { alignSelf: 'stretch' }]}>
      <Key label={`${label}: less`} hideLabel tone="plain" disabled={atMin} {...less} style={[styles.stepKey, { borderRightWidth: 1, borderColor: t.color.edge }]}>
        <T size="title" weight="label" ink={atMin ? 'quiet' : 'text'}>−</T>
      </Key>
      {text !== null ? (
        <TextInput
          ref={box}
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
          style={[textStyle(t, 'body', 'strong'), styles.stepValue, { color: t.color.text, fontSize: Math.max(16, t.type.body), textAlign: 'center', outlineWidth: 0, ...(wide ? { flex: 1, minWidth: 64 } : { width: 92 }) }]}
        />
      ) : (
        <Pressable
          role={onType ? 'button' : undefined}
          aria-label={`${label}: ${value}${onType ? '. Type a value' : ''}`}
          disabled={!onType}
          onPress={() => setText(typed ?? '')}
          style={[styles.stepValue, wide && { flex: 1 }]}
        >
          <T weight="label" center aria-live="polite" numberOfLines={1}>{value}</T>
        </Pressable>
      )}
      <Key label={`${label}: more`} hideLabel tone="plain" disabled={atMax} {...more} style={[styles.stepKey, { borderLeftWidth: 1, borderColor: t.color.edge }]}>
        <T size="title" weight="label" ink={atMax ? 'quiet' : 'text'}>+</T>
      </Key>
    </View>
    </InStrip>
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
      style={[styles.switch, { backgroundColor: value ? t.color.text : 'transparent', borderColor: value ? t.color.text : t.color.quiet, borderRadius: t.radius.large, opacity: disabled ? 0.4 : 1 }]}
    >
      <Animated.View style={[styles.thumb, { backgroundColor: value ? t.color.ground : t.color.quiet, borderRadius: t.radius.large }, thumb]} />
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

/** A few short choices, side by side, all the same width. */
export function Segments<V extends string | number>({ label, options, value, onChange, columns, flush }: { label: string; options: readonly Option<V>[]; value: V; onChange: (v: V) => void; columns?: number; flush?: boolean }) {
  // The words matter more than the pictures when there isn't room for both.
  const small = useSmall();
  const big = useTheme().type.body > 19 || small;
  return (
    <Strip role="radiogroup" label={label} cols={columns} flush={flush}>
      {options.map((o) => <Key key={String(o.value)} label={o.label} say={o.say} icon={big ? undefined : o.icon} role="radio" on={o.value === value} onPress={() => onChange(o.value)} style={styles.segment} />)}
    </Strip>
  );
}

/** One of a list, one to a line. The chosen one flips, like everything else you choose. */
export function Choice({ label, note, on, onPress, children }: { label: string; note?: string; on: boolean; onPress: () => void; children?: ReactNode }) {
  const t = useTheme();
  const ink = on ? t.color.ground : t.color.text;
  return (
    <Pressable role="radio" aria-checked={on} aria-label={label} onPress={() => { feel('tick'); onPress(); }} style={({ pressed }) => [styles.choice, { backgroundColor: on ? t.color.text : pressed ? t.color.key : 'transparent', borderRadius: t.radius.medium }]}>
      <View style={styles.choiceText}>
        <T weight="label" color={ink} numberOfLines={1}>{label}</T>
        {note ? <T size="small" color={on ? t.color.ground : t.color.quiet}>{note}</T> : null}
      </View>
      {children}
    </Pressable>
  );
}

/** A category's colour, wherever one is named. */
export function Mark({ color, style }: { color: string; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[{ width: 9, height: 9, borderRadius: Math.min(5, t.radius.small), backgroundColor: color }, style]} />;
}

/** Choices that wrap. One, or as many as you like. */
export function Chips<V extends string | number>({ label, options, value, onChange, many }: { label: string; options: readonly Option<V>[]; value: readonly V[] | V | null; onChange: (v: V) => void; many?: boolean }) {
  const t = useTheme();
  const has = (v: V) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View role={many ? 'group' : 'radiogroup'} aria-label={label} style={styles.chips}>
      {options.map((o) => (
        <Key key={String(o.value)} label={o.label} say={o.say} role={many ? 'checkbox' : 'radio'} on={has(o.value)} onPress={() => onChange(o.value)} style={styles.chip}>
          {o.color && <Mark color={o.color} />}
          {o.icon && <Icon name={o.icon} size={17} color={has(o.value) ? t.color.ground : t.color.text} />}
          <T weight="label" color={has(o.value) ? t.color.ground : t.color.text}>{o.label}</T>
        </Key>
      ))}
    </View>
  );
}

/** Keeps the box you're typing in above the keyboard: it tells the sheet it's on that it is the one. */
export const FocusCtx = createContext<((box: HostInstance | null) => void) | null>(null);

/** Asked how tall its words are, a box never says less than it already is. So flatten it, ask, and put it back. */
function tallOf(el: HTMLElement): number {
  const was = el.style.height;
  el.style.height = '0px';
  const tall = el.scrollHeight;
  el.style.height = was;
  return tall;
}

export function Field({ label, style, big, onFocus, autoFocus, ...rest }: TextInputProps & { label: string; big?: boolean }) {
  // A browser drags the whole page to whatever takes the focus, even something still sliding into place.
  const box = useRef<TextInputInstance>(null);
  useLayoutEffect(() => {
    if (WEB && autoFocus) (box.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
    // Only when it first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A long title wraps and pushes the rest down, instead of sliding off sideways. Phones do that by
  // themselves, and `numberOfLines` would stop them; a browser has to be told its height.
  const [tall, setTall] = useState(0);
  const { width } = useWindowDimensions();
  const t = useTheme();
  useLayoutEffect(() => {
    if (WEB && big && box.current) setTall(tallOf(box.current as unknown as HTMLElement));
  }, [rest.value, big, width, t]);
  const tell = useContext(FocusCtx);
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      // An iPhone doesn't redraw what's in the box, or the hint, when the size of text changes under it.
      key={WEB ? undefined : t.type.body}
      ref={box}
      autoFocus={WEB ? undefined : autoFocus}
      aria-label={label}
      placeholderTextColor={t.color.quiet}
      selectionColor={t.color.accent}
      keyboardAppearance={t.color.dark ? 'dark' : 'light'}
      allowFontScaling={false}
      {...rest}
      {...(big ? { multiline: true, submitBehavior: 'blurAndSubmit' as const, blurOnSubmit: true, scrollEnabled: false } : {})}
      {...(big && WEB ? { numberOfLines: 1 } : {})}
      onFocus={(e) => {
        setFocus(true);
        tell?.(box.current as HostInstance | null);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocus(false);
        rest.onBlur?.(e);
      }}
      style={[
        textStyle(t, big ? 'title' : 'body', big ? 'heavy' : 'text'),
        // Under 16, iPhones zoom the whole page in when you tap a field.
        { color: t.color.text, fontSize: Math.max(16, big ? t.type.title : t.type.body), lineHeight: undefined, minHeight: HIT, paddingVertical: 10, outlineWidth: 0, minWidth: 0 },
        big ? { paddingHorizontal: 0, lineHeight: Math.round(t.type.title * 1.18), ...(WEB ? { height: Math.max(HIT, tall), resize: 'none' } : {}) } as object : { paddingHorizontal: 12, borderRadius: t.radius.medium, borderWidth: 1, borderColor: focus ? t.color.text : t.color.edge },
        rest.multiline && !big && { minHeight: 96, textAlignVertical: 'top' },
        style,
      ]}
    />
  );
}

/** Opens and closes without the page jumping. Closed content isn't there at all. `top` is what it hangs from, and stays in sight with it. */
export function Fold({ open, children, top }: { open: boolean; children: ReactNode; top?: RefObject<HostInstance | null> }) {
  const t = useTheme();
  const ms = t.motion.still ? 0 : t.motion.ms(170);
  const [shown, setShown] = useState(open);
  /** Done opening: as tall as what's in it, whatever happens in there. */
  const [settled, setSettled] = useState(open);
  const [tall, setTall] = useState(0);
  if (open && !shown) setShown(true);
  if (open && !ms && !settled) setSettled(true);
  if (!open && settled) setSettled(false);
  /** -1: no height of its own. */
  const h = useSharedValue(open ? -1 : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    if (open) return undefined;
    h.set(ms ? tall : 0);
    if (ms) h.set(withTiming(0, { duration: ms }));
    const id = setTimeout(() => setShown(false), ms ? ms + 20 : 0);
    return () => clearTimeout(id);
    // `tall` is read, not watched: a measurement must not restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ms]);
  useEffect(() => {
    if (!open || settled || !tall) return;
    h.set(withTiming(tall, { duration: ms }));
    const id = setTimeout(() => setSettled(true), ms + 40);
    return () => clearTimeout(id);
  }, [open, settled, tall, ms, h]);
  useEffect(() => {
    if (settled) h.set(-1);
  }, [settled, h]);
  const show = useContext(ShowCtx);
  const foot = useRef<HostInstance>(null);
  /** Open from the start: nobody pressed anything, so nothing moves. */
  const always = useRef(open);
  useEffect(() => {
    if (!settled) always.current = false;
    if (always.current || !settled || !show) return undefined;
    const id = setTimeout(() => foot.current && show(top?.current ?? foot.current, foot.current), 40);
    return () => clearTimeout(id);
  }, [settled, show, top]);
  const style = useAnimatedStyle(() => (h.get() === -1 ? { height: 'auto', overflow: 'visible' } : { height: h.get(), overflow: 'hidden' }));
  if (!shown && !open) return null;
  // While it opens, what's inside is out of the flow. On a phone anything in the flow of
  // a box with no height gets no height either, and then there's nothing to open to.
  const body = settled ? null : open ? styles.foldLoose : { height: tall };
  return (
    <Animated.View style={style}>
      <View ref={foot} onLayout={(e) => setTall(e.nativeEvent.layout.height)} style={body}>{children}</View>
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
  joined: { flexGrow: 1, flexShrink: 1, minWidth: 0, alignSelf: 'stretch', paddingHorizontal: 2 },
  stacked: { flexDirection: 'column', gap: 3, paddingHorizontal: 1, minHeight: 56 },
  iconKey: { width: HIT, height: HIT, paddingHorizontal: 0, paddingVertical: 0, flexGrow: 0 },
  frame: { borderWidth: 1, overflow: 'hidden' },
  flush: { borderTopWidth: 1, borderBottomWidth: 1 },
  stripRow: { flexDirection: 'row', flexGrow: 1 },
  stripCell: { flexBasis: 0, flexShrink: 1, minWidth: 0 },
  segment: { minHeight: 46 },
  stepper: { flexDirection: 'row', alignItems: 'stretch', minHeight: HIT, borderWidth: 1, overflow: 'hidden' },
  stepKey: { width: 46, paddingHorizontal: 0, flexGrow: 0 },
  stepValue: { minWidth: 76, minHeight: HIT, paddingHorizontal: 4, justifyContent: 'center' },
  switch: { width: 52, height: 30, borderWidth: 2, paddingHorizontal: 3, justifyContent: 'center' },
  thumb: { width: 22, height: 20 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 10, paddingVertical: 5, marginHorizontal: -10 },
  choiceText: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 13 },
  foldLoose: { position: 'absolute', top: 0, left: 0, right: 0 },
});
