import { Storage } from 'expo-sqlite/kv-store';

export const kv = {
  get(key: string): string | null {
    try {
      return Storage.getItemSync(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): boolean {
    try {
      Storage.setItemSync(key, value);
      return true;
    } catch {
      return false;
    }
  },
  del(key: string): void {
    try {
      Storage.removeItemSync(key);
    } catch {
      /* nothing to remove */
    }
  },
  keys(): string[] {
    try {
      return Storage.getAllKeysSync();
    } catch {
      return [];
    }
  },
};

export const big = {
  get: (key: string): Promise<string | null> => Storage.getItem(key),
  set: (key: string, value: string): Promise<void> => Storage.setItem(key, value),
  del: async (key: string): Promise<void> => void (await Storage.removeItem(key)),
  keys: (): Promise<string[]> => Storage.getAllKeys(),
};

/** Nobody else writes here. */
export const SHARED = false;
export const onOutside = (_f: (key: string | null, value: string | null) => void): void => {};
export const keepQuietly = (): void => {};
export const isKept = async (): Promise<boolean | null> => true;
export const keepForever = async (): Promise<boolean | null> => true;
