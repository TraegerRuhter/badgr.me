/**
 * Makes the browser's Back button close whatever is open, and puts the tab in the address.
 *
 * Going back takes the browser a moment, and a sheet may close and another open within it ("Edit all
 * of it"). So the page says how many things it wants open, and the browser's history is brought into
 * line one move at a time. A Back we asked for ourselves must never be taken for one of yours.
 */
const depthOf = (state: unknown): number => {
  const d = (state as { depth?: unknown } | null)?.depth;
  return typeof d === 'number' ? d : 0;
};

let want = 0;
let tab: string | null = null;
/** Set while a Back of our own is on its way. */
let going: ReturnType<typeof setTimeout> | null = null;

/** Safari refuses after a hundred of these in half a minute. An address that's behind is better than a crash. */
function write(how: 'pushState' | 'replaceState', state: unknown, url?: string): void {
  try {
    history[how](state, '', url);
  } catch {
    /* it catches up next time */
  }
}
function showAddress(): void {
  if (tab === null || location.hash === (tab === 'reminders' ? '' : `#${tab}`)) return;
  write('replaceState', history.state, tab === 'reminders' ? location.pathname + location.search : `#${tab}`);
}
function settle(): void {
  if (going !== null) return;
  const at = depthOf(history.state);
  if (want < at) {
    going = setTimeout(() => (going = null), 2_000);
    history.go(want - at);
    return;
  }
  // The page underneath may have changed tab while something was open over it.
  showAddress();
  for (let d = at + 1; d <= want; d++) write('pushState', { depth: d });
}

export function readTab<T extends string>(tabs: readonly T[]): T | null {
  const h = location.hash.slice(1);
  return tabs.find((t) => t === h) ?? null;
}
export function showTab(to: string): void {
  tab = to;
  if (going === null) showAddress();
}
/** Call with how many things are open now. */
export function pushed(depth: number): void {
  want = depth;
  settle();
}
export function onBack(f: (depth: number) => void): void {
  // A reload starts with nothing open, whatever the last visit left behind.
  if (depthOf(history.state)) write('replaceState', null);
  addEventListener('popstate', (e) => {
    if (going !== null) {
      clearTimeout(going);
      going = null;
      settle();
      return;
    }
    want = depthOf(e.state);
    f(want);
  });
}
