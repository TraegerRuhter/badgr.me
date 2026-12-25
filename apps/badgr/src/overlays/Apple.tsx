import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { importRules } from '@alarmed/core';
import { appleLists } from '../device/apple';
import { importApple } from '../state/apple';
import { setting, useSettings } from '../state/store';
import { Chips, Key } from '../ui/kit';
import { Sheet } from '../ui/Sheet';
import { SettingRow } from '../screens/SettingRow';
import { T } from '../ui/theme';

/** Bring things in from the phone's Reminders app. Asking Siri to add there, then opening badgr.me, works nicely. */
export function Apple({ onClose, under }: { onClose: () => void; under: boolean }) {
  const s = useSettings();
  const [lists, setLists] = useState<string[] | null>(null);
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void appleLists().then(setLists);
  }, []);
  const go = async () => {
    setBusy(true);
    setSaid(await importApple());
    setBusy(false);
  };
  return (
    <Sheet title="Apple Reminders" onClose={onClose} under={under} short footer={<Key label={busy ? 'Bringing them in…' : 'Import now'} tone="accent" disabled={busy} onPress={() => void go()} style={{ flex: 1, minHeight: 50 }} />}>
      <T ink="quiet">Tell Siri to add something to Reminders, and it lands here the next time badgr.me opens.</T>
      {lists && lists.length > 0 && (
        <View style={{ marginTop: 14, gap: 8 }}>
          <T weight="strong">From</T>
          <Chips label="From which list" value={importRules(s).list} options={lists.map((l) => ({ value: l, label: l }))} onChange={(l) => setting('import.list', l)} />
        </View>
      )}
      {lists && !lists.length && <T ink="late" style={{ marginTop: 14 }}>badgr.me isn’t allowed to see your Reminders. Turn it on in the phone’s Settings.</T>}
      <View style={{ marginTop: 10 }}>
        {(['import.auto', 'import.undated', 'import.places', 'import.delete'] as const).map((k) => <SettingRow key={k} id={k} />)}
      </View>
      {said ? <T weight="strong" role="status" style={{ marginTop: 14 }}>{said}</T> : null}
    </Sheet>
  );
}
