/**
 * What's on the page before any of the code has been read. The last visit leaves the colours, the
 * badger and the big button behind, exactly where they were, and index.html draws them at once.
 */
import type { Theme } from '@alarmed/core';

const KEY = 'badgr.first';

/** The real page is there now, in the same place. */
export const dropFirst = (): void => document.getElementById('first')?.remove();

const box = (el: Element): number[] => {
  const b = el.getBoundingClientRect();
  return [b.left, b.top, b.width, b.height].map((n) => Math.round(n * 10) / 10);
};
export function keepFirst(t: Theme): void {
  const face = document.querySelector('[data-testid="face"] svg');
  const add = document.querySelector('[data-testid="add"]');
  const seen = (el: Element | null): el is Element => !!el && el.getClientRects().length > 0;
  try {
    localStorage.setItem(KEY, JSON.stringify({
      at: [innerWidth, innerHeight], ground: t.color.ground, dark: t.color.dark, stripe: [t.color.stripe, t.stripe],
      face: seen(face) ? [box(face), face.outerHTML] : null, add: seen(add) ? [box(add), t.color.fill] : null,
    }));
  } catch {
    // No room. It only costs the head start.
  }
}
