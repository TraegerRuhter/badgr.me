import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { addItems, edit, isLive, notesMode } from '@alarmed/core';
import { done } from '../state/do';
import { commit, use, useSettings } from '../state/store';
import { edit as openEditor } from '../state/ui';
import { Key } from '../ui/kit';
import { NotesBox } from '../ui/parts';
import { Sheet } from '../ui/Sheet';

/** Just the notes. Saves as you go: ticking off milk shouldn't need a Save button. */
export function NotesSheet({ id, of, onClose, under }: { id: string; of: 'reminders' | 'timers'; onClose: () => void; under: boolean }) {
  const s = useSettings();
  const row = use((x) => (x.doc[of] as { id: string; title: string; notes: string; deletedAt: string | null; completedAt?: string | null }[]).find((r) => r.id === id));
  const [mode, setMode] = useState(notesMode(row?.notes ?? '', s));
  const [loose, setLoose] = useState('');
  const gone = !row || !isLive(row as never);
  // Thrown out on another device while it was open here. An empty sheet over the page would just be in the way.
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  if (gone) return null;
  const write = (notes: string) => commit(null, (d, now) => edit(d, of, id, (r) => ({ ...r, notes }) as never, now));
  const end = () => {
    if (loose.trim()) write(addItems(row.notes, loose));
    onClose();
  };
  const open = of === 'reminders' && !row.completedAt;
  return (
    <Sheet
      title={row.title || 'Notes'}
      onClose={end}
      under={under}
      short
      footer={(small) => small ? null : (
        <>
          <Key label="Edit all of it" icon="pencil" onPress={() => { end(); openEditor(id); }} style={{ flex: 1 }} />
          {open && <Key label="Done" icon="check" tone="accent" onPress={() => { end(); done([id]); }} style={{ flex: 1 }} />}
        </>
      )}
    >
      <View style={{ minHeight: 180 }}>
        <NotesBox autoFocus={!row.notes} value={row.notes} mode={mode} onMode={setMode} onLoose={setLoose} onChange={write} />
      </View>
    </Sheet>
  );
}
