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

const write = (list: Backup[]) => {
  kv.set(LIST, JSON.stringify(list));
  setUi({ ...getUi() });
};

/** Only ones it made by itself are ever cleared out by itself. */
export async function backUp(auto: boolean): Promise<boolean> {
  const { doc, s } = get();
  const live = <T extends { deletedAt: string | null }>(l: T[]) => l.filter((x) => !x.deletedAt).length;
  const b: Backup = { id: uid(), at: Date.now(), auto, reminders: live(doc.reminders), timers: live(doc.timers) };
  try {
    await big.set(key(b.id), JSON.stringify(doc));
  } catch {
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
/** Keeps a copy of how things are first, so restoring the wrong one can be taken back. */
export async function restore(doc: Doc, label: string): Promise<number | null> {
  await backUp(false);
  return replaceAll(label, doc);
}
export const parseBackup = (text: string): Doc => readBackup(text, Date.now());
