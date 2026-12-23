import { emptyDoc, iso } from '@alarmed/core';
import { backups, dropBackup } from './backups';
import { commit, forgetUndos } from './store';
import { say, setUi } from './ui';

/** Really everything. Rows are marked deleted rather than vanishing, or another device would bring them straight back. */
export async function eraseAll(): Promise<void> {
  commit(null, (d, now) => {
    const gone = <T extends { deletedAt: string | null; updatedAt: string; title?: string; name?: string; notes?: string }>(l: T[]): T[] =>
      l.map((x) => ({ ...x, ...('title' in x ? { title: '' } : { name: '' }), ...('notes' in x ? { notes: '' } : {}), deletedAt: iso(now), updatedAt: iso(now) }));
    const at = Object.fromEntries([...new Set([...Object.keys(d.settings.values), ...Object.keys(d.settings.at)])].map((k) => [k, iso(now)]));
    const starters = emptyDoc(now).categories;
    return {
      v: 2, reminders: gone(d.reminders), timers: gone(d.timers), places: gone(d.places),
      categories: [...gone(d.categories.filter((c) => !starters.some((x) => x.id === c.id))), ...starters.map((c) => ({ ...c, updatedAt: iso(now) }))],
      settings: { values: {}, at },
    };
  });
  forgetUndos();
  for (const b of backups()) await dropBackup(b.id);
  setUi({ missed: [], ringing: [] });
  say('Everything’s gone. Clean burrow.');
}
