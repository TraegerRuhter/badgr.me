/**
 * What you open, you get to see. Near the foot of a page it would open behind the big button, as if
 * nothing had happened, so whatever scrolls it moves up just enough.
 */
import { createContext, useCallback, useEffect, useRef } from 'react';
import type { HostInstance } from 'react-native';
import { useTheme } from './theme';

/** From the top of one thing to the foot of another, and maybe a bit `more` below that. */
export type Show = (top: HostInstance, foot: HostInstance, more?: number) => void;
export const ShowCtx = createContext<Show | null>(null);

const AIR = 14;
/** Where to scroll to, from `from`, to have `a` to `b` in sight. Of more than fits: its top, and a good part of the rest. */
export function showAt(a: number, b: number, from: number, tall: number): number {
  const foot = b - a + AIR * 2 <= tall ? b : a + tall * 0.6;
  if (foot + AIR > from + tall) return foot + AIR - tall;
  return a - AIR < from ? Math.max(0, a - AIR) : from;
}

/** For a page that scrolls: `frame` goes round it, `watch` on it, and `show` in a ShowCtx over what's in it. */
export function useShow(scrollTo: (y: number, animated: boolean) => void) {
  const { still } = useTheme().motion;
  const frame = useRef<HostInstance>(null);
  const from = useRef(0);
  const go = useRef<(y: number) => void>(() => undefined);
  useEffect(() => {
    go.current = (y) => scrollTo(y, !still);
  }, [scrollTo, still]);
  const show = useCallback<Show>((top, foot, more = 0) => {
    frame.current?.measureInWindow((_fx, start, _fw, tall) => top.measureInWindow((_tx, y) => foot.measureInWindow((_x, low, _w, high) => {
      if (!tall) return;
      const at = from.current;
      const to = showAt(at + y - start, at + low + high + more - start, at, tall);
      if (Math.abs(to - at) > 1) go.current(to);
    })));
  }, []);
  const onScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number } } }) => {
    from.current = e.nativeEvent.contentOffset.y;
  }, []);
  return { frame, show, watch: { onScroll, scrollEventThrottle: 16 } };
}
