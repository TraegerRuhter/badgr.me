import { View } from 'react-native';
import { type Alert, clockParts, isWaiting, minuteOfDay, sayAway, sayDay } from '@alarmed/core';
import { useNow } from '../state/clock';
import { done } from '../state/do';
import { use, useSettings } from '../state/store';
import { edit, setUi, useUi } from '../state/ui';
import { Key } from '../ui/kit';
import { Sheet } from '../ui/Sheet';
import { Stripe, useColumns } from '../ui/Stripe';
import { T, useTheme } from '../ui/theme';

/** What went off while nobody was looking. Closing it is reading it. */
export function Missed({ onClose, under }: { onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const now = useNow();
  const cols = useColumns();
  const missed = [...useUi((u) => u.missed)].sort((a, b) => b.at - a.at);
  const end = () => {
    onClose();
    setUi({ missed: [] });
  };
  // Still waiting on you, not just still on the list: a daily one that's been done is there again for tomorrow.
  const waits = (a: Alert) => a.type === 'reminder' && isWaiting(a, doc, Math.max(now, a.at));
  const open = missed.filter(waits);
  return (
    <Sheet title="While you were away" onClose={end} under={under} short footer={<>
      {open.length > 1 && <Key label="All done" icon="check" onPress={() => { done(open.map((a) => a.itemId)); end(); }} style={{ flex: 1 }} />}
      <Key label="Got it" tone="accent" onPress={end} style={{ flex: 1 }} />
    </>}>
      <View style={{ marginLeft: -12 }}>
        {missed.map((a) => {
          const r = doc.reminders.find((x) => x.id === a.itemId);
          const c = clockParts(minuteOfDay(a.at), s);
          const still = waits(a);
          const name = (r ?? doc.timers.find((x) => x.id === a.itemId))?.title || (a.type === 'timer' ? 'Timer' : 'Something you deleted');
          return (
            <View key={a.key} style={{ flexDirection: 'row', minHeight: 56, alignItems: 'center' }}>
              <View style={{ width: cols.time, alignItems: 'flex-end' }}>
                <T size="time" weight="digits">{c.digits}<T size="small" weight="digits" ink="quiet">{c.suffix ? ` ${c.suffix}` : ''}</T></T>
              </View>
              <Stripe color={still ? t.color.late : undefined} />
              <View style={{ flex: 1, paddingLeft: 4 }}>
                <T weight="strong" numberOfLines={2}>{name}</T>
                <T size="small" ink="quiet">{[sayDay(a.at, now, s), still ? sayAway(a.at, now) : a.type === 'timer' ? 'Finished' : 'Taken care of'].join(' · ')}</T>
              </View>
              {still && r && <Key label="Open" size="small" tone="plain" onPress={() => { end(); edit(r.id); }} />}
              {still && r && <Key label="Done" size="small" onPress={() => done([r.id])} />}
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}
