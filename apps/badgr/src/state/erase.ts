import { emptyDoc, stampAfter } from '@alarmed/core';
import { kv } from '../device/disk';
import { backups, dropBackup } from './backups';
import { forgetLines } from './do';
import { commit, forgetPast } from './store';
import { say, setUi } from './ui';

/** Really everything. Rows are marked deleted rather than vanishing, or another device would bring them straight back. */
export async function eraseAll(): Promise<void> {
  commit(null, (d, now) => {
    const gone = <T extends { deletedAt: string | null; updatedAt: string; title?: string; name?: string; notes?: string }>(l: T[]): T[] =>
      l.map((x) => {
        const at = stampAfter(now, x.updatedAt);
        return { ...x, ...('title' in x ? { title: '' } : { name: '' }), ...('notes' in x ? { notes: '' } : {}), ...('steps' in x ? { steps: [] } : {}), ...('address' in x ? { address: '', lat: 0, lng: 0 } : {}), deletedAt: at, updatedAt: at };
      });
    const at = Object.fromEntries([...new Set([...Object.keys(d.settings.values), ...Object.keys(d.settings.at)])].map((k) => [k, stampAfter(now, d.settings.at[k])]));
    const starters = emptyDoc(now).categories;
    return {
      v: 2, reminders: gone(d.reminders), timers: gone(d.timers), places: gone(d.places),
      categories: [...gone(d.categories.filter((c) => !starters.some((x) => x.id === c.id))), ...starters.map((c) => ({ ...c, updatedAt: stampAfter(now, d.categories.find((x) => x.id === c.id)?.updatedAt) }))],
      settings: { values: {}, at },
      ...(d.gone ? { gone: d.gone } : {}),
    };
  });
  forgetPast();
  forgetLines();
  for (const b of backups()) await dropBackup(b.id);
  // Where you've been, and what the apps before this one left here.
  kv.del('badgr.where');
  for (const k of kv.keys()) if (k.startsWith('alarmed.')) kv.del(k);
  setUi({ missed: [], ringing: [], picked: null, query: null });
  say('Everything’s gone. Clean burrow.');
}
