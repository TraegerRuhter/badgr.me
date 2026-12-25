import type { AppleReminder } from '@alarmed/core';
export const appleLists = async (): Promise<string[]> => [];
export const readApple = async (_list: string): Promise<{ found: AppleReminder[]; remove: (ids: readonly string[]) => Promise<number> } | null> => null;
