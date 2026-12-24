import { useEffect, useRef, useState, type RefObject } from 'react';
import type { HostInstance } from 'react-native';

const CAN = 'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])';
const open: HTMLElement[] = [];

/** Focus goes in when it opens, stays in while it's up, and goes back where it was afterwards. */
export function useModal(ref: RefObject<HostInstance | null>, active: boolean, onEscape: () => void): void {
  const esc = useRef(onEscape);
  useEffect(() => {
    esc.current = onEscape;
  });
  useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (!active || !el) return;
    const before = document.activeElement as HTMLElement | null;
    open.push(el);
    if (!el.contains(document.activeElement)) {
      el.tabIndex = -1;
      el.focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== el) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        esc.current();
      }
      if (e.key !== 'Tab') return;
      const all = [...el.querySelectorAll<HTMLElement>(CAN)].filter((x) => x.offsetParent !== null && !x.hasAttribute('disabled'));
      if (!all.length) return;
      const first = all[0];
      const last = all[all.length - 1];
      const on = document.activeElement;
      if (e.shiftKey && (on === first || on === el)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && on === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      open.splice(open.indexOf(el), 1);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [ref, active]);
}

/** The button that led to the next step went with the last one. Put the keyboard back inside. */
export function refocus(ref: RefObject<HostInstance | null>): void {
  const el = ref.current as unknown as HTMLElement | null;
  if (!el || (document.activeElement && document.activeElement !== document.body)) return;
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

/** How much of the window the on-screen keyboard covers. */
export function useKeyboard(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const read = () => {
      const gap = Math.round(window.innerHeight - v.height - v.offsetTop);
      setH(v.scale > 1.01 || gap < 80 ? 0 : gap);
    };
    v.addEventListener('resize', read);
    v.addEventListener('scroll', read);
    return () => {
      v.removeEventListener('resize', read);
      v.removeEventListener('scroll', read);
    };
  }, []);
  return h;
}

export function useKeys(keys: (e: { key: string; meta: boolean; shift: boolean; typing: boolean; prevent: () => void }) => void): void {
  const f = useRef(keys);
  useEffect(() => {
    f.current = keys;
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      f.current({ key: e.key, meta: e.metaKey || e.ctrlKey, shift: e.shiftKey, typing: /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable, prevent: () => e.preventDefault() });
    };
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
  }, []);
}

/** The parts of the window React doesn't draw: the bar above, the overscroll behind, the form controls. */
export function paint(ground: string, dark: boolean): void {
  const root = document.documentElement;
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.style.backgroundColor = ground;
  document.body.style.backgroundColor = ground;
  let m = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!m) {
    m = document.createElement('meta');
    m.name = 'theme-color';
    document.head.append(m);
  }
  m.content = ground;
}
