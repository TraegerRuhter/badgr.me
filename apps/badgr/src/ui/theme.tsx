import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, useColorScheme, useWindowDimensions, type TextProps, type TextStyle } from 'react-native';
import { theme, type Palette, type Theme } from '@alarmed/core';
import { useReducedMotion } from 'react-native-reanimated';
import { useSettings } from '../state/store';
import { BESIDE } from '../state/ui';
import { useTextScale } from '../device/textScale';

const Ctx = createContext<Theme | null>(null);

export function useTheme(): Theme {
  const t = useContext(Ctx);
  if (!t) throw new Error('No theme here');
  return t;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const s = useSettings();
  const dark = useColorScheme() !== 'light';
  const reduceMotion = useReducedMotion();
  const scale = useTextScale();
  const value = useMemo(() => {
    const t = theme(s, { dark, reduceMotion });
    if (!t.followPhone || scale === 1) return t;
    // What's big already needn't grow as far, or a time pushes what it's about off the line.
    const type = Object.fromEntries(Object.entries(t.type).map(([k, v]) => [k, Math.round(v * (k === 'huge' || k === 'time' ? Math.min(scale, 1.35) : scale) * 2) / 2])) as Theme['type'];
    return { ...t, type };
  }, [s, dark, reduceMotion, scale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Swap the theme for part of the screen: a preview of another coat, a deeper layer of the burrow. */
export function Themed({ value, children }: { value: Theme; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export type Size = keyof Theme['type'];
export type Weight = keyof Theme['font'];
type Ink = Exclude<keyof Palette, 'dark'>;

const WEIGHT: Record<Weight, TextStyle['fontWeight']> = { text: '400', strong: '600', heavy: '800', label: '700', digits: '700' };
const TIGHT: Record<Size, number> = { huge: 1, title: 1.12, head: 1.25, body: 1.38, small: 1.35, time: 1 };

export function textStyle(t: Theme, size: Size, weight: Weight): TextStyle {
  const family = t.font[weight];
  const px = weight === 'label' ? Math.round(t.type[size] * t.labelScale * 2) / 2 : t.type[size];
  return {
    fontSize: px,
    lineHeight: Math.round(px * TIGHT[size]),
    ...(family ? { fontFamily: family } : { fontWeight: WEIGHT[weight] }),
    ...(weight === 'digits' ? { fontVariant: ['tabular-nums'] } : {}),
    ...(weight === 'heavy' && size !== 'small' && size !== 'body' ? { letterSpacing: -0.012 * t.type[size] } : {}),
  };
}

export interface TProps extends TextProps {
  size?: Size;
  weight?: Weight;
  ink?: Ink;
  color?: string;
  center?: boolean;
}
export function T({ size = 'body', weight = 'text', ink = 'text', color, center, style, ...rest }: TProps) {
  const t = useTheme();
  return (
    <Text
      // The theme has already done it.
      allowFontScaling={false}
      {...rest}
      style={[textStyle(t, size, weight), { color: color ?? t.color[ink] }, center && styles.center, style]}
    />
  );
}
const styles = StyleSheet.create({ center: { textAlign: 'center' } });

/** The smallest phones, where a word matters more than a picture of it. */
export function useSmall(): boolean {
  return useWindowDimensions().width < 360;
}
/** A phone on its side: hardly any height, so what isn't needed goes. */
export function useFlat(): boolean {
  const { width, height } = useWindowDimensions();
  return height < 480 && width > height;
}
/** Room for the panel whether or not anything is in it, so opening something never moves the list. */
export function useVast(): boolean {
  return useWindowDimensions().width >= 1400;
}
/** Room for a panel beside the list. */
export function useWide(): boolean {
  return useWindowDimensions().width >= BESIDE;
}
