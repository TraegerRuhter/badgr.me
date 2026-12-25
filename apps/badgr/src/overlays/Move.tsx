import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { REGISTRY } from '@alarmed/core';
import { bringOver, canMove, cancelMove, isGone, sendOff } from '../state/move';
import { use } from '../state/store';
import { goTab, say, setUi } from '../state/ui';
import { Field, Key, Line } from '../ui/kit';
import { Sheet } from '../ui/Sheet';
import { T } from '../ui/theme';

/** Everything to another device, once. Its Home Screen icon and its browser count as two. */
export function Move({ onClose, under }: { onClose: () => void; under: boolean }) {
  const empty = use((x) => !x.doc.reminders.some((r) => !r.deletedAt) && !x.doc.timers.some((r) => !r.deletedAt));
  const [code, setCode] = useState('');
  const [gone, setGone] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState<'send' | 'bring' | null>(null);
  const [trouble, setTrouble] = useState('');
  const able = canMove();

  useEffect(() => {
    if (!code || gone) return undefined;
    const id = setInterval(() => void isGone(code).then((x) => x && setGone(true), () => {}), 3_000);
    return () => clearInterval(id);
  }, [code, gone]);

  const work = (what: 'send' | 'bring', f: () => Promise<void>) => {
    setBusy(what);
    setTrouble('');
    void f().catch((e: Error) => setTrouble(e.message)).finally(() => setBusy(null));
  };
  const send = () => work('send', async () => {
    setGone(false);
    setCode(await sendOff());
  });
  const bring = () => work('bring', async () => {
    const n = await bringOver(typed);
    onClose();
    goTab('reminders');
    say(`Here they are: ${n.reminders} ${n.reminders === 1 ? 'reminder' : 'reminders'} and ${n.timers} ${n.timers === 1 ? 'timer' : 'timers'}.`);
  });

  const into = (
    <View style={{ gap: 8 }}>
      <T size="head" weight="label" role="heading" aria-level={3}>Bring it here</T>
      <T ink="quiet">On the device that has your reminders: Settings, Move, Get a code.</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Field label="Code from the other device" value={typed} onChangeText={setTyped} onSubmitEditing={bring} placeholder="K7-4F9P-2MXT" autoCapitalize="characters" autoCorrect={false} autoComplete="off" spellCheck={false} returnKeyType="go" style={{ flex: 1 }} />
        <Key label={busy === 'bring' ? 'Opening…' : 'Bring it'} tone={empty ? 'accent' : 'key'} disabled={busy !== null || !typed.trim()} onPress={bring} testID="bring" />
      </View>
    </View>
  );
  const out = (
    <View style={{ gap: 8 }}>
      <T size="head" weight="label" role="heading" aria-level={3}>Send it from here</T>
      {code ? (
        <>
          <T size="huge" weight="digits" selectable aria-label={`The code is ${code.split('').join(' ')}`} testID="move-code">{code}</T>
          <T ink={gone ? 'text' : 'quiet'} aria-live="polite">{gone ? 'It’s there. This copy stays as it was, so pause or erase it if you don’t want both ringing.' : 'Good for an hour, and only once. On the other device: Settings, Move, and type it in.'}</T>
          {!gone && <Key label="Never mind" size="small" tone="plain" onPress={() => { void cancelMove(code).catch(() => {}); setCode(''); }} style={{ alignSelf: 'flex-start', marginLeft: -12 }} />}
        </>
      ) : (
        <>
          <T ink="quiet">Everything goes: reminders, timers, places and settings. It’s sealed with the code before it leaves.</T>
          <Key label={busy === 'send' ? 'Packing…' : 'Get a code'} icon="share" tone={empty ? 'key' : 'accent'} disabled={busy !== null || empty} onPress={send} testID="get-code" />
        </>
      )}
    </View>
  );
  return (
    <Sheet title="Move" half onClose={onClose} under={under} short>
      {able ? (
        <View style={{ gap: 18 }}>
          {trouble ? <T ink="late" role="alert">{trouble}</T> : null}
          {empty ? into : out}
          <Line />
          {empty ? out : into}
          <T size="small" ink="quiet">Want two devices to stay the same from now on? That’s Sync.</T>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <T>Moving goes through your home server, and this device doesn’t know its address yet.</T>
          <Key label="Put it in" tone="accent" onPress={() => { onClose(); goTab('settings'); setUi({ settingQuery: REGISTRY['sync.url'].label }); }} />
          <T size="small" ink="quiet">No server? Backups, then Save a file, does the same job by hand.</T>
        </View>
      )}
    </Sheet>
  );
}
