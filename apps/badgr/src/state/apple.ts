import { importRules, planImport } from '@alarmed/core';
import { readApple } from '../device/apple';
import { commit, flush, get } from './store';
import { say } from './ui';

/** Says what happened, in a sentence. */
export async function importApple(): Promise<string> {
  const { s } = get();
  const list = importRules(s).list;
  const got = await readApple(list).catch(() => null);
  if (!got) return 'badgr.me isn’t allowed to see your Reminders.';
  const plan = planImport(got.found, get().doc, s, Date.now());
  if (plan.reminders.length) {
    commit(`${plan.reminders.length} brought in`, (d) => ({ ...d, reminders: [...d.reminders, ...plan.reminders], places: [...d.places, ...plan.places] }));
    // Ours has to be on disk before theirs is thrown away.
    flush();
    if (plan.taken.length && !get().unsaved) await got.remove(plan.taken);
  }
  const n = plan.reminders.length;
  return n ? `${n} brought in from ${list}${plan.places.length ? `. ${plan.places.length} ${plan.places.length === 1 ? 'needs' : 'need'} a pin on the map` : ''}.` : `Nothing new in ${list}.`;
}
export async function importOnOpen(): Promise<void> {
  if (!importRules(get().s).auto) return;
  const text = await importApple();
  if (!text.startsWith('Nothing')) say(text);
}
