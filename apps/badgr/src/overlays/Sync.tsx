import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { fileDay, sayAway, sayWhen, syncRules } from '@alarmed/core';
import { looksLikeRecoveryCode } from '@alarmed/crypto';
import { copy, giveFile, takeFile } from '../device/files';
import { hello, type Hello } from '../device/home';
import { useNow } from '../state/clock';
import { setting, useSettings } from '../state/store';
import { say } from '../state/ui';
import { boxFromServer, join, leaveVault, makeVault, newPassphrase, sealedFile, showCode, syncNow, takeSealed, useSync } from '../state/sync';
import { Field, Key, Switch, Strip } from '../ui/kit';
import { Line, Rule } from '../ui/parts';
import { SettingRow } from '../screens/SettingRow';
import { Sheet } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';

type Going = 'start' | 'new' | 'join' | 'code';

/** Your own devices, in step. */
/**
 * An iPhone offers to make up a password, in a panel over half the sheet, and drops what you were typing. This one is
 * typed again on every device you have, so it has to be yours. Apple has no switch for that. Passing for a texted code
 * is what people get by with, and `e2e/iphone-sync.yaml` types one to see that it still does.
 */
const OWN = Platform.OS === 'ios' ? { textContentType: 'oneTimeCode' as const } : {};

export function Sync({ onClose, under }: { onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const now = useNow();
  const sync = useSync();
  const [step, setStep] = useState<Going>('start');
  const [asked, setAsked] = useState<{ of: string; home: Hello | null } | null>(null);
  const of = `${s['sync.url']} ${s['sync.key']}`;
  /** undefined = still asking. */
  const home = asked?.of === of ? asked.home : undefined;
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [sheet, setSheet] = useState('');
  const [box, setBox] = useState<{ sealed: Uint8Array | string; from: string } | null>(null);
  const [trouble, setTrouble] = useState('');
  const [part, setPart] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void hello(s).then((got) => live && setAsked({ of, home: got }));
    return () => {
      live = false;
    };
    // Only when the address or password changes, not on every setting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of]);

  const run = async (f: () => Promise<void>) => {
    setTrouble('');
    setBusy(true);
    try {
      await f();
    } catch (e) {
      setTrouble((e as Error).message);
    }
    setBusy(false);
  };
  const start = () => run(async () => {
    setSheet(await makeVault(pass));
    setPass('');
    setAgain('');
    setStep('code');
  });
  const pickFile = () => run(async () => {
    const f = await takeFile('.badgr,.txt,text/plain');
    if (f) setBox({ sealed: new TextDecoder().decode(f.bytes).trim(), from: f.name });
  });
  const enter = () => run(async () => {
    if (!box) return;
    const words = pass.trim();
    // The recovery code looks nothing like a passphrase, so either goes in the one box.
    await join(box.sealed, looksLikeRecoveryCode(words) ? { code: words } : { passphrase: pass });
    setPass('');
    setBox(null);
    setStep('start');
    say('In. Your devices will keep up with each other now.');
  });
  const saveFile = () => run(async () => {
    const how = await giveFile(`badgr.me-${fileDay(Date.now())}.badgr`, await sealedFile(), 'text/plain');
    if (how === 'saved') say('Saved to your downloads. It’s locked with your passphrase.');
  });
  const openFile = () => run(async () => {
    const f = await takeFile('.badgr,.txt,text/plain');
    if (!f) return;
    await takeSealed(new TextDecoder().decode(f.bytes).trim());
    say('Merged. Nothing was replaced, only brought up to date.');
  });
  const err = trouble ? <T ink="late" role="alert">{trouble}</T> : null;

  if (step === 'code') {
    return (
      <Sheet title="Write this down" half onClose={() => { setSheet(''); setStep('start'); }} under={under} short footer={<Key label="I’ve written it down" tone="accent" onPress={() => { setSheet(''); setStep('start'); }} style={{ flex: 1, minHeight: 50 }} />}>
        <T>If you forget the passphrase, this opens the vault. Nothing else can, and nobody can send you a new one.</T>
        <View style={{ backgroundColor: t.color.key, borderRadius: t.radius.medium, padding: 16, marginVertical: 16 }}><T selectable size="head" weight="strong" testID="recovery" style={{ lineHeight: 28 }}>{sheet}</T></View>
        <Key label="Copy it" icon="copy" onPress={() => void copy(sheet).then((ok) => say(ok ? 'Copied. Paste it somewhere safe.' : 'Couldn’t copy. Write it by hand.'))} />
      </Sheet>
    );
  }
  if (step === 'new') {
    const weak = pass.length > 0 && pass.length < 10;
    return (
      <Sheet title="Pick a passphrase" half onClose={() => setStep('start')} under={under} short footer={<Key label={busy ? 'Making the lock…' : 'Make the vault'} tone="accent" disabled={busy || pass.length < 10 || pass !== again} onPress={() => void start()} style={{ flex: 1, minHeight: 50 }} testID="make-vault" />}>
        <View style={{ gap: 12 }}>
          <T>Four or five words that don’t belong together work well. You’ll type it once on each device.</T>
          <Field label="Passphrase" value={pass} onChangeText={setPass} secureTextEntry autoComplete="new-password" {...OWN} autoCapitalize="none" autoCorrect={false} placeholder="Passphrase" autoFocus />
          <Field label="Passphrase again" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" {...OWN} autoCapitalize="none" autoCorrect={false} placeholder="Once more" />
          {weak ? <T ink="late">Ten letters at the very least.</T> : again && pass !== again ? <T ink="late">Those two aren’t the same.</T> : null}
          {err}
        </View>
      </Sheet>
    );
  }
  if (step === 'join') {
    return (
      <Sheet title="Join a vault" half onClose={() => { setStep('start'); setBox(null); }} under={under} short footer={<Key label={busy ? 'Trying the lock…' : 'Join'} tone="accent" disabled={busy || !box || !pass} onPress={() => void enter()} style={{ flex: 1, minHeight: 50 }} testID="join-vault" />}>
        <View style={{ gap: 12 }}>
          {home?.vaults.map((v) => (
            <Key key={v.id} label={`On your server, saved ${sayWhen(v.at, now, s)}`} icon="lock" on={box?.from === v.id ? true : undefined} onPress={() => void run(async () => setBox({ sealed: await boxFromServer(v.id), from: v.id }))} style={{ justifyContent: 'flex-start' }} />
          ))}
          <Key label={box && typeof box.sealed === 'string' ? box.from : 'A file from the other device'} icon="arrive" on={box && typeof box.sealed === 'string' ? true : undefined} onPress={() => void pickFile()} style={{ justifyContent: 'flex-start' }} />
          <Field label="Passphrase or recovery code" value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" placeholder="Passphrase, or the recovery code" onSubmitEditing={() => void enter()} />
          <T size="small" ink="quiet">What’s already on this device stays, and the two are merged.</T>
          {err}
        </View>
      </Sheet>
    );
  }

  const rules = syncRules(s);
  return (
    <Sheet title="Sync" onClose={onClose} under={under} short footer={sync.vault ? <Key label={sync.busy ? 'Syncing…' : 'Sync now'} icon="sync" tone="accent" disabled={sync.busy || !home || !rules.on} onPress={() => void syncNow()} style={{ flex: 1, minHeight: 50 }} testID="sync-now" /> : undefined}>
      {sync.vault === false && (
        <View style={{ gap: 12 }}>
          <T>Everything gets locked on this device before it goes anywhere. Your server only keeps a box it can’t open.</T>
          <Key label="Start on this device" icon="lock" tone="accent" onPress={() => setStep('new')} style={{ minHeight: 50 }} testID="new-vault" />
          <Key label="I have a vault already" icon="arrive" onPress={() => setStep('join')} style={{ minHeight: 50 }} testID="have-vault" />
        </View>
      )}
      {sync.vault && (
        <View style={{ gap: 4 }}>
          <T size="head" weight="label" ink={sync.trouble ? 'late' : 'text'}>{sync.trouble ? 'Stuck' : !rules.on ? 'Paused' : !home ? 'By file only' : sync.lastAt ? 'In step' : 'About to go'}</T>
          <T ink={sync.trouble ? 'late' : 'quiet'} role={sync.trouble ? 'alert' : undefined}>{sync.trouble ?? (sync.lastAt ? `Last ${sayAway(sync.lastAt, Math.max(now, sync.lastAt)).replace(' late', ' ago')}` : home ? 'Not yet.' : 'No server answered. Pass files between devices instead.')}</T>
        </View>
      )}
      <View style={{ marginTop: 18, borderTopWidth: 1, borderTopColor: t.color.line }}>
        <Rule label="Home server" value={home === undefined ? 'Looking…' : home ? 'Found' : 'None'} open={part === 'server'} onToggle={() => setPart(part === 'server' ? null : 'server')}>
          <SettingRow id="sync.url" />
          <SettingRow id="sync.key" />
          <T size="small" ink="quiet">{home ? `It answers, and holds ${home.vaults.length} ${home.vaults.length === 1 ? 'vault' : 'vaults'}.` : 'Nothing answers at that address.'}</T>
        </Rule>
        {sync.vault && (
          <>
            <Rule label="By file" value="No server needed" open={part === 'file'} onToggle={() => setPart(part === 'file' ? null : 'file')}>
              <Strip>
                <Key label="Save a file" icon="share" disabled={busy} onPress={() => void saveFile()} />
                <Key label="Open a file" icon="arrive" disabled={busy} onPress={() => void openFile()} />
              </Strip>
            </Rule>
            <Rule label="Recovery code" value="Hidden" open={part === 'code'} onToggle={() => { setPart(part === 'code' ? null : 'code'); setPass(''); setTrouble(''); }}>
              <Field label="Passphrase" value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Passphrase" />
              <Key label={busy ? 'Working…' : 'Show it'} disabled={busy || !pass} onPress={() => void run(async () => { const c = await showCode(pass); setPass(''); setSheet(c); setStep('code'); })} />
            </Rule>
            <Rule label="Passphrase" value="Change it" open={part === 'pass'} onToggle={() => { setPart(part === 'pass' ? null : 'pass'); setPass(''); setAgain(''); setTrouble(''); }}>
              <Field label="Passphrase now" value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="The one you have" />
              <Field label="New passphrase" value={again} onChangeText={setAgain} secureTextEntry {...OWN} autoCapitalize="none" autoCorrect={false} placeholder="The new one, ten letters or more" />
              <Key label={busy ? 'Changing the lock…' : 'Change it'} disabled={busy || !pass || again.length < 10} onPress={() => void run(async () => { await newPassphrase(pass, again); setPass(''); setAgain(''); setPart(null); say('Changed. Your other devices keep working.'); })} />
            </Rule>
            <Line label="Pause"><Switch label="Pause sync" value={!rules.on} onChange={(v) => setting('sync.paused', v)} /></Line>
            <Key label="Leave the vault on this device" tone="plain" onPress={() => void run(async () => { await leaveVault(); say('Left. Your reminders stay here, and so does the box on the server.'); })} style={{ alignSelf: 'flex-start', marginLeft: -12 }}><T weight="strong" ink="late">Leave the vault on this device</T></Key>
          </>
        )}
      </View>
      {err}
    </Sheet>
  );
}
