/** The phone app has no address bar. */
export const readTab = <T extends string>(_tabs: readonly T[]): T | null => null;
export const showTab = (_tab: string): void => {};
export const pushed = (_depth: number): void => {};
export const onBack = (_f: (depth: number) => void): void => {};
