import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CATEGORY_COLORS, isLive, isOpen, put, stamp, uid, type Category } from '@alarmed/core';
import { drop } from '../state/do';
import { commit, use } from '../state/store';
import { Icon } from '../ui/Icon';
import { Field, IconKey, Key, Segments } from '../ui/kit';
import { Sheet } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';

const NAMES = ['Blue', 'Green', 'Amber', 'Red', 'Purple', 'Teal', 'Yellow', 'Grey'];

const blank = (scope: Category['scope'], color: string): Category => ({ ...stamp(Date.now()), id: uid(), name: '', scope, color });

export function Categories({ onClose, under }: { onClose: () => void; under: boolean }) {
  const t = useTheme();
  const doc = use((x) => x.doc);
  const [scope, setScope] = useState<Category['scope']>('reminder');
  const [open, setOpen] = useState<string | null>(null);
  const list = doc.categories.filter((c) => isLive(c) && c.scope === scope);
  const save = (c: Category) => commit(null, (d, n) => put(d, 'categories', c, n));
  const add = () => {
    const used = new Set(list.map((c) => c.color));
    const c = blank(scope, CATEGORY_COLORS.find((x) => !used.has(x)) ?? CATEGORY_COLORS[0]);
    save(c);
    setOpen(c.id);
  };
  const end = () => {
    // A new one nobody named was never really made.
    for (const c of doc.categories) if (isLive(c) && !c.name.trim()) commit(null, (d, n) => put(d, 'categories', { ...c, deletedAt: new Date(n).toISOString() }, n));
    onClose();
  };
  return (
    <Sheet title="Categories" onClose={end} under={under} short footer={<Key label="New category" icon="plus" tone="accent" onPress={add} style={{ flex: 1 }} />}>
      <Segments label="For" value={scope} onChange={(v) => { setScope(v); setOpen(null); }} options={[{ value: 'reminder', label: 'Reminders' }, { value: 'timer', label: 'Timers' }]} />
      <View style={{ marginTop: 10 }}>
        {list.map((c) => {
          const n = scope === 'reminder' ? doc.reminders.filter((r) => isOpen(r) && r.categoryId === c.id).length : doc.timers.filter((x) => isLive(x) && x.categoryId === c.id).length;
          return (
            <View key={c.id} style={{ borderBottomWidth: 1, borderBottomColor: t.color.line, paddingVertical: 6 }}>
              <View style={styles.row}>
                <Pressable role="button" aria-label={`Colour of ${c.name || 'new category'}`} aria-expanded={open === c.id} onPress={() => setOpen(open === c.id ? null : c.id)} style={styles.color}><View style={[styles.dot, { backgroundColor: c.color }]} /></Pressable>
                <Field label="Category name" autoFocus={!c.name} value={c.name} onChangeText={(name) => save({ ...c, name })} placeholder="Name it" maxLength={200} style={styles.name} />
                <T size="small" ink="quiet">{n || ''}</T>
                <IconKey icon="trash" label={`Delete ${c.name || 'this category'}`} color={t.color.quiet} size={20} onPress={() => drop('categories', [c.id])} />
              </View>
              {open === c.id && (
                <View role="radiogroup" aria-label="Colour" style={styles.colors}>
                  {CATEGORY_COLORS.map((hex, i) => (
                    <Pressable key={hex} role="radio" aria-checked={hex === c.color} aria-label={NAMES[i]} onPress={() => save({ ...c, color: hex })} style={styles.color}>
                      <View style={[styles.big, { backgroundColor: hex }]}>{hex === c.color && <Icon name="check" size={18} color="#141517" />}</View>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          );
        })}
        {!list.length && <T ink="quiet" style={{ paddingVertical: 24 }}>None yet.</T>}
      </View>
    </Sheet>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  color: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 20, height: 20, borderRadius: 10 },
  big: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  colors: { flexDirection: 'row', flexWrap: 'wrap', paddingBottom: 6 },
  name: { flex: 1, backgroundColor: 'transparent', paddingHorizontal: 4 },
});
