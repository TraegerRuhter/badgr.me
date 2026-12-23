import * as Calendar from 'expo-calendar';
import type { AppleReminder } from '@alarmed/core';

export async function appleLists(): Promise<string[]> {
  try {
    if (!(await Calendar.requestRemindersPermissions()).granted) return [];
    return (await Calendar.getCalendars(Calendar.EntityTypes.REMINDER)).map((c) => c.title).filter(Boolean);
  } catch {
    return [];
  }
}
/** Null = not allowed. */
export async function readApple(list: string): Promise<{ found: AppleReminder[]; remove: (ids: readonly string[]) => Promise<number> } | null> {
  if (!(await Calendar.requestRemindersPermissions()).granted) return null;
  const all = await Calendar.getCalendars(Calendar.EntityTypes.REMINDER);
  // Never some other list by default: "import from Groceries" must not empty Work.
  const from = all.find((c) => c.title.toLowerCase() === list.toLowerCase());
  if (!from) return { found: [], remove: async () => 0 };
  const items = await from.listReminders(null, null, Calendar.ReminderStatus.INCOMPLETE);
  const time = (v: string | Date | undefined | null): number | null => {
    const t = v ? new Date(v).getTime() : NaN;
    return Number.isFinite(t) ? t : null;
  };
  return {
    found: items.filter((x) => x.id).map((x) => ({ id: x.id as string, title: x.title ?? '', notes: x.notes ?? '', due: time(x.dueDate) ?? time(x.startDate), place: x.location?.trim() || null })),
    remove: async (ids) => {
      let n = 0;
      for (const x of items) {
        if (!x.id || !ids.includes(x.id)) continue;
        await x.delete().then(() => n++, () => {});
      }
      return n;
    },
  };
}
