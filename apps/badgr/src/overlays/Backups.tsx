import { useState } from 'react';
import { View } from 'react-native';
import { isLive, sayWhen, shareable, type Doc } from '@alarmed/core';
import { giveFile, takeFile } from '../device/files';
import { useNow } from '../state/clock';
import { backUp, backups, dropBackup, parseBackup, readCopy, restore } from '../state/backups';
import { get, use, useSettings } from '../state/store';
import { say, undoNow, useUi } from '../state/ui';
import { IconKey, Key } from '../ui/kit';
import { Sheet } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';

const count = (d: Doc) => ({ reminders: d.reminders.filter(isLive).length, timers: d.timers.filter(isLive).length });
const sayCount = (c: { reminders: number; timers: number }) => `${c.reminders} ${c.reminders === 1 ? 'reminder' : 'reminders'}, ${c.timers} ${c.timers === 1 ? 'timer' : 'timers'}`;

export function Backups({ onClose, under }: { onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const now = useNow();
  const doc = use((x) => x.doc);
  useUi((u) => u);
  const list = backups();
  const [asking, setAsking] = useState<{ doc: Doc; name: string } | null>(null);
  const [trouble, setTrouble] = useState('');

  const back = async () => {
    if (!asking) return;
    const id = await restore(asking.doc, 'Backup restored');
    setAsking(null);
    onClose();
    say('Backup restored. How it was before is in Backups too.', { action: id === null ? undefined : { label: 'Undo', run: () => undoNow(id) } });
  };
  const out = async () => {
    const day = new Date().toISOString().slice(0, 10);
    // Passwords and addresses belong to this device. They don't go in a file you might send someone.
    const how = await giveFile(`badgr.me-${day}.json`, JSON.stringify(shareable(get().doc, true), null, 1), 'application/json');
    if (how === 'saved') say('Saved to your downloads.');
  };
  const pick = async () => {
    setTrouble('');
    const f = await takeFile('.json,application/json,text/plain');
    if (!f) return;
    try {
      setAsking({ doc: parseBackup(new TextDecoder().decode(f.bytes)), name: f.name });
    } catch (e) {
      setTrouble((e as Error).message);
    }
  };

  if (asking) {
    return (
      <Sheet title="Restore this one?" onClose={() => setAsking(null)} under={under} short footer={<><Key label="Keep what I have" onPress={() => setAsking(null)} style={{ flex: 1 }} /><Key label="Restore it" tone="accent" onPress={() => void back()} style={{ flex: 1 }} testID="restore" /></>}>
        <T size="head" weight="strong">{asking.name}</T>
        <T>{sayCount(count(asking.doc))}</T>
        <T ink="quiet" style={{ marginTop: 10 }}>Right now you have {sayCount(count(doc))}. A copy of that is kept first, so you can come back.</T>
      </Sheet>
    );
  }
  return (
    <Sheet title="Backups" onClose={onClose} under={under} short footer={<Key label="Back up now" tone="accent" onPress={() => void backUp(false).then((ok) => say(ok ? 'Backed up.' : 'No room to keep another copy.', { bad: !ok }))} style={{ flex: 1 }} testID="backup-now" />}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Key label="Save a file" icon="share" onPress={() => void out()} style={{ flex: 1 }} />
        <Key label="Open a file" icon="arrive" onPress={() => void pick()} style={{ flex: 1 }} />
      </View>
      <T size="small" ink="quiet" style={{ marginTop: 6 }}>Alarmed backups open here too.</T>
      {trouble ? <T ink="late" role="alert" style={{ marginTop: 8 }}>{trouble}</T> : null}
      <View style={{ marginTop: 14 }}>
        {list.map((b) => (
          <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 58, borderBottomWidth: 1, borderBottomColor: t.color.line }}>
            <View style={{ flex: 1 }}>
              <T weight="strong">{sayWhen(b.at, now, s)}</T>
              <T size="small" ink="quiet">{sayCount(b)}{b.auto ? '' : ' · made by hand'}</T>
            </View>
            <Key label="Restore" say={`Restore the backup from ${sayWhen(b.at, now, s)}`} size="small" onPress={() => void readCopy(b.id).then((d) => (d ? setAsking({ doc: d, name: sayWhen(b.at, now, s) }) : setTrouble('That copy can’t be read any more.')))} />
            <IconKey icon="trash" label="Delete this backup" size={20} color={t.color.quiet} onPress={() => void dropBackup(b.id)} />
          </View>
        ))}
        {!list.length && <T ink="quiet">{s['keep.backup'] === 'off' ? 'None yet, and Settings says not to make them by itself.' : 'None yet. The first one makes itself within a day.'}</T>}
      </View>
    </Sheet>
  );
}
