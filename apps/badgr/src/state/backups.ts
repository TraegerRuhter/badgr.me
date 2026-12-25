/** Copies kept on this device. The list is small and quick to read; the copies themselves are not. */
import { backupsToDrop, cleanDoc, readBackup, uid, type Doc } from '@alarmed/core';
import { big, kv } from '../device/disk';
import { get, replaceAll } from './store';
import { getUi, setUi } from './ui';

export interface Backup {
  id: string;
  at: number;
  auto: boolean;
  reminders: number;
  timers: number;
}
const LIST = 'badgr.snaps';
const key = (id: string) => `badgr.snap.${id}`;

export function backups(): Backup[] {
  try {
    const v: unknown = JSON.parse(kv.get(LIST) ?? '[]');
    return Array.isArray(v) ? (v as Backup[]).filter((b) => typeof b?.id === 'string' && typeof b.at === 'number').sort((a, b) => b.at - a.at) : [];
  } catch {
    return [];
  }
}
export const lastBackupAt = (): number | null => backups().find((b) => b.auto)?.at ?? null;

const live = (l: { deletedAt: string | null }[]): number => l.filter((x) => !x.deletedAt).length;
const write = (list: Backup[]) => {
  kv.set(LIST, JSON.stringify(list));
  setUi({ ...getUi() });
};

/** Alarmed's own copies come along too, once, and its originals stay where they were. */
export async function bringOldBackups(): Promise<void> {
  if (kv.get(LIST) !== null) return;
  let old: unknown;
  try {
    old = JSON.parse(kv.get('alarmed.snaps') ?? 'null');
  } catch {
    return;
  }
  if (!Array.isArray(old)) return;
  const found: Backup[] = [];
  for (const o of old as { id?: unknown; createdAt?: unknown }[]) {
    const at = Date.parse(String(o?.createdAt));
    const text = typeof o?.id === 'string' ? kv.get(`alarmed.snap.${o.id}`) : null;
    if (!text || Number.isNaN(at)) continue;
    try {
      const doc = readBackup(text, Date.now());
      const b: Backup = { id: uid(), at, auto: false, reminders: live(doc.reminders), timers: live(doc.timers) };
      await big.set(key(b.id), JSON.stringify(doc));
      found.push(b);
    } catch {
      /* one that can't be read shouldn't cost us the others */
    }
  }
  if (found.length) write([...found, ...backups()]);
}

/** Goes up when everything is erased: a copy that was still being written then is a copy of what's gone. */
let wipes = 0;

/** Only ones it made by itself are ever cleared out by itself. */
export async function backUp(auto: boolean): Promise<boolean> {
  const era = wipes;
  const { doc, s } = get();
  // A copy of nothing is worth nothing, and enough of them would push out the ones that are.
  if (auto && !live(doc.reminders) && !live(doc.timers) && !live(doc.places)) return false;
  const b: Backup = { id: uid(), at: Date.now(), auto, reminders: live(doc.reminders), timers: live(doc.timers) };
  try {
    await big.set(key(b.id), JSON.stringify(doc));
  } catch {
    return false;
  }
  if (era !== wipes) {
    await big.del(key(b.id)).catch(() => {});
    return false;
  }
  const list = [b, ...backups()];
  const gone = new Set(backupsToDrop(list.filter((x) => x.auto), s).map((x) => x.id));
  write(list.filter((x) => !gone.has(x.id)));
  await Promise.all([...gone].map((id) => big.del(key(id)).catch(() => {})));
  return true;
}
export async function readCopy(id: string): Promise<Doc | null> {
  const raw = await big.get(key(id)).catch(() => null);
  if (!raw) return null;
  try {
    return cleanDoc(JSON.parse(raw), Date.now());
  } catch {
    return null;
  }
}
export async function dropBackup(id: string): Promise<void> {
  write(backups().filter((b) => b.id !== id));
  await big.del(key(id)).catch(() => {});
}
/** Every copy, on the list or not: one that was cut off half way through being made isn't. */
export async function wipeBackups(): Promise<void> {
  wipes++;
  const known = backups();
  write([]);
  const all = await big.keys().catch(() => []);
  await Promise.all([...new Set([...known.map((b) => key(b.id)), ...all.filter((k) => k.startsWith(key('')))])].map((k) => big.del(k).catch(() => {})));
}
/** Keeps a copy of how things are first, so restoring the wrong one can be taken back. */
export async function restore(doc: Doc, label: string): Promise<number | null> {
  await backUp(false);
  return replaceAll(label, doc);
}
export const parseBackup = (text: string): Doc => readBackup(text, Date.now());
