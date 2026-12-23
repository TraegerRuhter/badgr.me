/** Makes the browser's Back button close whatever is open, and puts the tab in the address. */
const depthOf = (state: unknown): number => {
  const d = (state as { depth?: unknown } | null)?.depth;
  return typeof d === 'number' ? d : 0;
};

export function readTab<T extends string>(tabs: readonly T[]): T | null {
  const h = location.hash.slice(1);
  return tabs.find((t) => t === h) ?? null;
}
export function showTab(tab: string): void {
  history.replaceState(history.state, '', tab === 'reminders' ? location.pathname + location.search : `#${tab}`);
}
/** Call with how many things are open now. */
export function pushed(depth: number): void {
  const at = depthOf(history.state);
  if (depth > at) history.pushState({ depth }, '');
  else if (depth < at) history.go(depth - at);
}
export function onBack(f: (depth: number) => void): void {
  // A reload starts with nothing open, whatever the last visit left behind.
  if (depthOf(history.state)) history.replaceState(null, '');
  addEventListener('popstate', (e) => f(depthOf(e.state)));
}
