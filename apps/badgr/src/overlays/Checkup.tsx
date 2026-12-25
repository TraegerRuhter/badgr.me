import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { DAY, DEFAULTS, REGISTRY, SEC, glance, iso, isLive, mutes, newReminder, put, quietEnd, sayThen, type Mute } from '@alarmed/core';
import { heldByPhone, openPhoneSettings, pushState } from '../device/notify';
import { askWhere, wherePermission, type WherePermission } from '../device/position';
import { isKept, keepForever } from '../device/disk';
import { canHear, wakeSound } from '../device/sound';
import { hasRealAlarms, realAlarms, realAlarmsBlocked } from '../device/realAlarm';
import { useNow } from '../state/clock';
import { commit, setting, use, useSettings } from '../state/store';
import { goTab, open, say, setUi } from '../state/ui';
import { TEST, clearTest } from '../state/do';
import { askMay, lookMay, useMay } from '../state/may';
import { arm, phoneRunsOut } from '../state/watch';
import { useSync } from '../state/sync';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import { Key } from '../ui/kit';
import { Sheet } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';

const WEB = process.env.EXPO_OS === 'web';
interface Finding {
  id: string;
  ok: boolean | null;
  title: string;
  text: string;
  fix?: { label: string; run: () => void };
}

/** The worst first. */
const rank = (x: Finding): number => (x.ok === false ? 0 : x.ok === null ? 1 : 2);

/** Will it ring? Every reason it might not, checked just now, each with the way to put it right. */
export function Checkup({ onClose, under }: { onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const unsaved = use((x) => x.unsaved);
  const now = useNow();
  const sync = useSync();
  const may = useMay();
  const [where, setWhere] = useState<WherePermission | null>(null);
  const [push, setPush] = useState<Awaited<ReturnType<typeof pushState>> | null>(null);
  const [held, setHeld] = useState<number | null>(null);
  const [kept, setKept] = useState<boolean | null>(true);
  const [real, setReal] = useState(realAlarms);
  const look = useCallback(async () => {
    await lookMay();
    setWhere(await wherePermission());
    setPush(await pushState());
    setHeld(await heldByPhone());
    setKept(await isKept());
    setReal(realAlarms());
  }, []);
  useEffect(() => {
    clearTest();
    const first = setTimeout(() => void look(), 0);
    const id = setInterval(() => void look(), 3_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [look]);

  const g = glance(doc, s, now);
  const places = doc.reminders.some((r) => isLive(r) && r.place && !r.completedAt);
  const lost = doc.places.filter((p) => isLive(p) && p.unplaced);
  const toSetting = (key: 'sync.url' | 'sound.melody') => () => {
    onClose();
    goTab('settings');
    setUi({ settingQuery: REGISTRY[key].label });
  };
  /** Your own settings, when they're what keeps it quiet. */
  const turnOn = (key: Exclude<Mute, 'sound.melody' | 'sound.volume' | 'quiet.on'>) => ({ label: 'Turn it on', run: () => setting(key, true) });
  const why: Record<Mute, () => Omit<Finding, 'id'>> = {
    'alerts.reminders': () => ({ ok: false, title: 'Reminders are switched off', text: 'They stay on the list and never ring.', fix: turnOn('alerts.reminders') }),
    'alerts.places': () => ({ ok: false, title: 'Places are switched off', text: 'Nothing rings when you get there, or leave.', fix: turnOn('alerts.places') }),
    'alerts.timers': () => ({ ok: false, title: 'Timers are switched off', text: 'They run out without a word.', fix: turnOn('alerts.timers') }),
    'alerts.remindersSound': () => ({ ok: null, title: 'Reminders make no sound', text: 'They show up, silently.', fix: turnOn('alerts.remindersSound') }),
    'alerts.placesSound': () => ({ ok: null, title: 'Places make no sound', text: 'They show up, silently.', fix: turnOn('alerts.placesSound') }),
    'sound.melody': () => ({ ok: null, title: 'The alarm sound is “Nothing”', text: 'It shows up, silently, unless a reminder has a sound of its own.', fix: { label: 'Choose', run: toSetting('sound.melody') } }),
    'sound.volume': () => ({ ok: null, title: 'The volume is at zero', text: 'While badgr.me is open it rings without a sound.', fix: { label: 'Turn it up', run: () => setting('sound.volume', DEFAULTS['sound.volume']) } }),
    'quiet.on': () => ({ ok: null, title: `Quiet hours until ${sayThen(quietEnd(now, s) ?? now, now, s)}`, text: `${s['quiet.how'] === 'hold' ? 'Whatever was going to ring waits until then.' : 'Whatever rings shows up without a sound.'}${s['quiet.urgent'] ? ' Urgent ones and timers still ring.' : ' Timers still ring.'}` }),
  };
  const out = phoneRunsOut();
  const soon = out !== null && out < now + 3 * DAY ? out : null;
  const list: Finding[] = [];
  if (s['alerts.paused']) list.push({ id: 'paused', ok: false, title: 'Everything is paused', text: 'Nothing will ring until you turn it back on.', fix: { label: 'Turn it on', run: () => setting('alerts.paused', false) } });
  else for (const key of mutes(doc, s, now)) list.push({ id: key, ...why[key]() });
  if (unsaved) list.push({ id: 'full', ok: false, title: 'No room to save', text: 'Delete some backups, or free up space on this device.', fix: { label: 'Backups', run: () => open({ kind: 'backups' }) } });
  if (may) {
    list.push(
      may === 'yes' ? { id: 'may', ok: true, title: 'badgr.me may notify you', text: held !== null ? `Your phone is holding ${held} ${held === 1 ? 'alarm' : 'alarms'}${out !== null && soon === null ? `, enough until ${sayThen(out, now, s)}` : ''}.` : 'Allowed.' }
      : may === 'ask' ? { id: 'may', ok: false, title: 'badgr.me may not notify you yet', text: 'Without it, alarms only ring while badgr.me is open.', fix: { label: 'Allow', run: () => void askMay().then(look) } }
      : may === 'no' ? { id: 'may', ok: false, title: 'Notifications are blocked', text: WEB ? 'Your browser remembers a “no”. Change it in the site settings, by the address.' : 'Turn them on in the phone’s Settings.', fix: WEB ? undefined : { label: 'Settings', run: openPhoneSettings } }
      : { id: 'may', ok: false, title: 'This browser can’t notify', text: 'On an iPhone, add badgr.me to the Home Screen first: Share, then Add to Home Screen.' },
    );
  }
  if (WEB && push && may === 'yes') {
    list.push(
      push === 'on' ? { id: 'push', ok: true, title: 'Rings when badgr.me is closed', text: 'Your home server has the next alarms, sealed.' }
      : push === 'install' ? { id: 'push', ok: false, title: 'Only rings while it’s open', text: 'Add badgr.me to the Home Screen and open it from there: Share, then Add to Home Screen.' }
      : push === 'unsupported' ? { id: 'push', ok: false, title: 'Only rings while it’s open', text: 'This browser can’t be woken up from outside.' }
      : push === 'noserver' ? { id: 'push', ok: false, title: 'Only rings while it’s open', text: 'No home server answered, and that’s what does the ringing when badgr.me is closed.', fix: { label: 'Set it', run: toSetting('sync.url') } }
      : { id: 'push', ok: false, title: 'Only rings while it’s open', text: 'Ringing when closed is switched off.', fix: { label: 'Turn it on', run: () => { setting('alerts.push', true); setTimeout(() => void look(), 1500); } } },
    );
  }
  if (WEB && !canHear()) list.push({ id: 'sound', ok: null, title: 'No sound until you touch the page', text: 'Browsers keep pages quiet until then.', fix: { label: 'Wake it', run: () => void wakeSound().then(look) } });
  if (soon !== null) list.push({ id: 'room', ok: null, title: `Open badgr.me by ${sayThen(soon, now, s)}`, text: 'iPhones hold 64 alarms at a time, and you have plenty. Opening badgr.me sets the next ones. It asks you to if you forget.' });
  if (!WEB && hasRealAlarms() && !s['alerts.real']) list.push({ id: 'real', ok: null, title: 'Silent mode silences alarms', text: 'badgr.me can use the phone’s real alarms instead.', fix: { label: 'Use them', run: () => setting('alerts.real', true) } });
  if (s['alerts.real'] && realAlarmsBlocked()) list.push({ id: 'real', ok: null, title: 'Real alarms are blocked', text: 'They ring as ordinary notifications instead, and silent mode silences those.', fix: { label: 'Settings', run: openPhoneSettings } });
  else if (s['alerts.real'] && real.trouble) list.push({ id: 'real', ok: false, title: 'The phone turned down a real alarm', text: `It rings as an ordinary notification instead, and silent mode silences those. The phone said: ${real.trouble}` });
  else if (s['alerts.real'] && real.count) list.push({ id: 'real', ok: true, title: 'Rings through silent mode', text: `The phone has ${real.count} real ${real.count === 1 ? 'alarm' : 'alarms'} set.` });
  if (places && where && where !== 'always') {
    list.push({
      id: 'where', ok: where === 'open' && WEB ? null : false, title: where === 'open' ? 'Places only work while it’s open' : 'badgr.me can’t see where you are',
      text: where === 'open' ? (WEB ? 'A web page can’t watch for places in the background. The phone app can.' : 'Choose Always for location in the phone’s Settings.') : 'Reminders at places need it.',
      fix: where === 'ask' ? { label: 'Allow', run: () => void askWhere().then(() => { arm(0); void look(); }) } : WEB ? undefined : { label: 'Settings', run: openPhoneSettings },
    });
  }
  if (lost.length) list.push({ id: 'pin', ok: false, title: `${lost.length === 1 ? `${lost[0].name} has` : `${lost.length} places have`} no pin`, text: 'They came in with a name but no spot on the map, so they can’t ring.', fix: { label: 'Put it in', run: () => open({ kind: 'place', draft: lost[0], isNew: false }) } });
  if (kept === false) list.push({ id: 'keep', ok: null, title: 'The browser might clear this out', text: 'If it runs low on space, or you don’t visit for a while. Installing badgr.me, or syncing, prevents that.', fix: { label: 'Ask it not to', run: () => void keepForever().then((ok) => { say(ok ? 'It promised.' : 'It wouldn’t promise. Install badgr.me, or sync.'); void look(); }) } });
  if (sync.vault) list.push({ id: 'sync', ok: sync.trouble === null, title: sync.trouble ? 'Sync is stuck' : 'Sync is working', text: sync.trouble ?? (sync.lastAt ? `Last at ${sayThen(sync.lastAt, now, s)}.` : 'About to go.'), fix: sync.trouble ? { label: 'Look', run: () => open({ kind: 'sync' }) } : undefined });

  const bad = list.filter((x) => x.ok === false).length;
  /** Not a word about whether it will ring before that's known. */
  const sure = bad > 0 || (may !== null && (!WEB || may !== 'yes' || push !== null));
  const test = () => {
    commit(null, (d, n) => put(d, 'reminders', newReminder(n, { id: TEST, title: 'Testing, testing', notes: 'If you can see this, it works.', dueAt: iso(n + 10 * SEC), nag: { mode: 'off', everyMin: 5, times: 1, escalate: 'none', until: null }, source: 'test' }), n));
    arm(0);
    say('Coming in 10 seconds. Close badgr.me to try it for real.', { ms: 9_000 });
  };
  return (
    <Sheet title="Check-up" onClose={onClose} under={under} short footer={<Key label="Ring me in 10 seconds" icon="bell" tone="accent" onPress={test} style={{ flex: 1, minHeight: 50 }} testID="test-alarm" />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingBottom: 8 }}>
        {t.face && <Badger size={64} level={bad ? 5 : 0} />}
        <View style={{ flex: 1 }}>
          <T size="head" weight="label">{bad ? `${bad} ${bad === 1 ? 'thing' : 'things'} could stop it ringing` : sure ? 'It will ring.' : 'Having a look…'}</T>
          <T ink="quiet">{g.next ? `Next: ${sayThen(g.next.at, now, s)}, ${g.next.title || 'untitled'}` : 'Nothing lined up right now.'}</T>
        </View>
      </View>
      {[...list].sort((a, b) => rank(a) - rank(b)).map((x) => (
        <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8, borderTopWidth: 1, borderTopColor: t.color.line }}>
          <Icon name={x.ok ? 'check' : 'warning'} size={22} color={x.ok ? t.color.good : x.ok === null ? t.color.accent : t.color.late} />
          <View style={{ flex: 1 }}>
            <T weight="strong">{x.title}</T>
            <T size="small" ink="quiet">{x.text}</T>
          </View>
          {x.fix && <Key label={x.fix.label} size="small" onPress={x.fix.run} />}
        </View>
      ))}
    </Sheet>
  );
}
