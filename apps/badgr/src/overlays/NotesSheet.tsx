import { useState } from 'react';
import { View } from 'react-native';
import { edit, isLive, notesMode } from '@alarmed/core';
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
  if (!row || !isLive(row as never)) return null;
  const open = of === 'reminders' && !row.completedAt;
  return (
    <Sheet
      title={row.title || 'Notes'}
      onClose={onClose}
      under={under}
      short
      footer={
        <>
          <Key label="Edit all of it" icon="pencil" onPress={() => { onClose(); openEditor(id); }} style={{ flex: 1 }} />
          {open && <Key label="Done" icon="check" tone="accent" onPress={() => { done([id]); onClose(); }} style={{ flex: 1 }} />}
        </>
      }
    >
      <View style={{ minHeight: 180 }}>
        <NotesBox autoFocus={!row.notes} value={row.notes} mode={mode} onMode={setMode} onChange={(notes) => commit(null, (d, now) => edit(d, of, id, (r) => ({ ...r, notes }) as never, now))} />
      </View>
    </Sheet>
  );
}
