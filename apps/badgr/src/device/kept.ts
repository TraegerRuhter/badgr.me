import { kv } from './disk';

/** A small table kept beside the document. Anything that isn't one, whatever got in there, reads as empty. */
export function kept<T>(key: string): Record<string, T> {
  try {
    const v: unknown = JSON.parse(kv.get(key) ?? 'null');
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null)) as Record<string, T>) : {};
  } catch {
    return {};
  }
}
