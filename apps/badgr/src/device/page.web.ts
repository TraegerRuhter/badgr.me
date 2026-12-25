export const pageUrl = (): string | null => `${location.origin}${location.pathname}`;
/** The network came back. A page can stand open through it going. */
export const onReach = (f: () => void): void => addEventListener('online', f);
