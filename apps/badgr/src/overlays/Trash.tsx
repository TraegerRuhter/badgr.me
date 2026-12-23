import { View } from 'react-native';
import { edit, ms, sayDay, trash, type Collection } from '@alarmed/core';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { act } from '../state/ui';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { Key } from '../ui/kit';
import { Sheet } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';

const KIND: Record<Collection, IconName> = { reminders: 'list', timers: 'timer', places: 'pin', categories: 'tag' };

export function Trash({ onClose, under }: { onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const now = useNow();
  const doc = use((x) => x.doc);
  const items = trash(doc).filter((x) => x.row.title || x.row.name);
  const back = (list: typeof items) =>
    act(list.length === 1 ? `“${list[0].row.title ?? list[0].row.name}” is back` : `${list.length} are back`, (d, n) => list.reduce((x, i) => edit(x, i.where, i.row.id, (r) => ({ ...r, deletedAt: null }) as never, n), d));
  return (
    <Sheet title="Trash" onClose={onClose} under={under} short>
      <T ink="quiet">{items.length ? `Kept for ${s['keep.trash']} ${s['keep.trash'] === 1 ? 'day' : 'days'}, then gone.` : 'Empty. Nothing thrown out lately.'}</T>
      {items.map((x) => (
        <View key={`${x.where}${x.row.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, borderBottomWidth: 1, borderBottomColor: t.color.line }}>
          <Icon name={KIND[x.where]} size={20} color={t.color.quiet} />
          <View style={{ flex: 1 }}>
            <T weight="strong" numberOfLines={1}>{x.row.title || x.row.name}</T>
            <T size="small" ink="quiet">Thrown out {sayDay(ms(x.row.deletedAt) ?? now, now, s).toLowerCase().replace(/^(\w{3} )(\w)/, (_, a: string, b: string) => a + b)}</T>
          </View>
          <Key label="Put back" size="small" onPress={() => back([x])} />
        </View>
      ))}
      {items.length > 1 && <Key label={`Put all ${items.length} back`} icon="reopen" tone="ghost" onPress={() => back(items)} style={{ marginTop: 16 }} />}
    </Sheet>
  );
}
