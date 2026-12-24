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

/** Put the keyboard away. */
export const stopTyping = (): void => (document.activeElement as HTMLElement | null)?.blur();

export interface Room {
  /** How tall the page is, keyboard or not. */
  height: number;
  /** How much of its foot the on-screen keyboard covers. */
  covered: number;
  /** The keyboard is up. */
  typing: boolean;
}
/** The most there has been to see at each width: turning the phone starts a new one. */
const most = new Map<number, number>();
function measure(): Room {
  const v = window.visualViewport;
  const page = document.getElementById('root')?.getBoundingClientRect().height || window.innerHeight;
  if (!v || v.scale > 1.01) return { height: page, covered: 0, typing: false };
  const width = Math.round(v.width);
  const full = Math.max(most.get(width) ?? 0, v.height);
  most.set(width, full);
  const el = document.activeElement as HTMLElement | null;
  const writing = !!el && (/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable);
  // Browsers tell this three ways: the page shrinks, only what shows of it does, or both numbers do.
  // What they agree on is that far less can be seen than before, and there's a box being typed in.
  const gap = Math.round(page - v.height - v.offsetTop);
  return { height: page, covered: gap < 80 ? 0 : gap, typing: writing && full - v.height > 120 };
}
// Before anything is open, so there's a full page to compare with.
measure();
export function useRoom(): Room {
  const [room, setRoom] = useState(measure);
  useEffect(() => {
    const read = () => setRoom((was) => {
      const now = measure();
      return was.height === now.height && was.covered === now.covered && was.typing === now.typing ? was : now;
    });
    read();
    const v = window.visualViewport;
    v?.addEventListener('resize', read);
    v?.addEventListener('scroll', read);
    addEventListener('resize', read);
    document.addEventListener('focusin', read);
    document.addEventListener('focusout', read);
    return () => {
      v?.removeEventListener('resize', read);
      v?.removeEventListener('scroll', read);
      removeEventListener('resize', read);
      document.removeEventListener('focusin', read);
      document.removeEventListener('focusout', read);
    };
  }, []);
  return room;
}

/** In a group of choices, or along the tabs, the arrows go to the next one and choose it, as they do in anything a browser draws itself. */
function arrows(e: KeyboardEvent): boolean {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  const el = (e.target as HTMLElement).closest<HTMLElement>('[role="radio"],[role="tab"]');
  if (!by || !el || e.metaKey || e.ctrlKey || e.altKey) return false;
  const kind = el.getAttribute('role');
  const group = el.closest(kind === 'tab' ? '[role="tablist"],[role="navigation"]' : '[role="radiogroup"]');
  const all = [...(group?.querySelectorAll<HTMLElement>(`[role="${kind}"]`) ?? [])].filter((x) => x.getAttribute('aria-disabled') !== 'true');
  if (all.length < 2) return false;
  const next = all[(all.indexOf(el) + by + all.length) % all.length];
  e.preventDefault();
  next.focus();
  next.click();
  return true;
}

export function useKeys(keys: (e: { key: string; meta: boolean; shift: boolean; typing: boolean; prevent: () => void }) => void): void {
  const f = useRef(keys);
  useEffect(() => {
    f.current = keys;
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (arrows(e)) return;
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
