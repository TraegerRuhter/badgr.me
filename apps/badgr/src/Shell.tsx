import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { paint, useKeys } from './device/modal';
import { get, useSettings } from './state/store';
import { act, addReminder, addTimer, getUi, goTab, open, setUi, undoNow, useFolded, useUi, type Tab } from './state/ui';
import { edit as editRow, sections } from '@alarmed/core';
import { useNow } from './state/clock';
import { done, drop, pauseReminder, shift, snooze } from './state/do';
import { Badger } from './ui/Badger';
import type { IconName } from './ui/icons';
import { Icon } from './ui/Icon';
import { Chips, IconKey, Key } from './ui/kit';
import { Toast } from './ui/Toast';
import { T, useTheme, useWide } from './ui/theme';
import { Reminders } from './screens/Reminders';
import { Places } from './screens/Places';
import { Timers } from './screens/Timers';
import { Settings } from './screens/Settings';
import { Overlays } from './overlays/Overlays';
import { Ring } from './overlays/Ring';
import { useLetters } from './ui/fonts';

const TABS: { id: Tab; label: string; icon: IconName; add: string }[] = [
  { id: 'reminders', label: 'Reminders', icon: 'list', add: 'Badgr me about…' },
  { id: 'places', label: 'Places', icon: 'pin', add: 'Remind me somewhere…' },
  { id: 'timers', label: 'Timers', icon: 'timer', add: 'Time something…' },
  { id: 'settings', label: 'Settings', icon: 'burrow', add: '' },
];
const PAGES: Record<Tab, () => React.JSX.Element> = { reminders: Reminders, places: Places, timers: Timers, settings: Settings };

function add(tab: Tab): void {
  if (tab === 'reminders') addReminder();
  if (tab === 'places') addReminder({ dueAt: null, anchorAt: null, slotAt: null }, 'place');
  if (tab === 'timers') addTimer();
}

export function Shell() {
  const t = useTheme();
  const s = useSettings();
  const wide = useWide();
  const inset = useSafeAreaInsets();
  const ready = useLetters(s['look.font']);
  const tab = useUi((u) => u.tab);
  const picked = useUi((u) => u.picked);
  const covered = useUi((u) => u.overlays.length > 0);
  const ringing = useUi((u) => u.ringing.length > 0);
  const [seen, setSeen] = useState<readonly Tab[]>([tab]);
  if (!seen.includes(tab)) setSeen([...seen, tab]);
  const bar = useRef<HostInstance>(null);
  const [barTall, setBarTall] = useState(120);

  useEffect(() => paint(t.color.ground, t.color.dark), [t]);
  useKeys(({ key, meta, shift: big, typing, prevent }) => {
    if (meta && key.toLowerCase() === 'z' && !big && !typing) {
      prevent();
      return undoNow();
    }
    if (typing || meta || getUi().ringing.length) return undefined;
    if (key === 'Escape' && getUi().picked) return setUi({ picked: null });
    if (getUi().overlays.length && !wide) return undefined;
    if (key === 'n') {
      prevent();
      return add(tab);
    }
    if (key === '/') {
      prevent();
      return setUi({ query: getUi().query ?? '' });
    }
    if (key === '?') return open({ kind: 'help' });
    const i = Number(key) - 1;
    return TABS[i] ? goTab(TABS[i].id) : undefined;
  });

  if (!ready) return <View style={{ flex: 1, backgroundColor: t.color.ground }} />;
  const now = TABS.find((x) => x.id === tab) as (typeof TABS)[number];
  const addKey = now.add ? (
    <Key label={now.add} tone="accent" onPress={() => add(tab)} style={styles.add} testID="add">
      <Icon name="plus" size={22} color={t.color.onFill} />
      <T size="head" weight="heavy" color={t.color.onFill}>{now.add}</T>
    </Key>
  ) : null;
  const pages = (
    <View style={styles.fill}>
      {TABS.filter((x) => seen.includes(x.id)).map((x) => {
        const Page = PAGES[x.id];
        return <View key={x.id} style={[styles.fill, x.id !== tab && styles.off]} aria-hidden={x.id !== tab || undefined}><Page /></View>;
      })}
    </View>
  );
  const hideBehind = (covered && !wide) || ringing;

  return (
    <View style={[styles.fill, { backgroundColor: t.color.ground }]}>
      <StatusBar style={t.color.dark ? 'light' : 'dark'} />
      <View style={[styles.fill, wide && styles.across]} aria-hidden={hideBehind || undefined}>
        {wide && (
          <View role="navigation" aria-label="Pages" style={[styles.side, { borderRightColor: t.color.line, paddingTop: inset.top + 20 }]}>
            <View style={styles.name}>{t.face && <Badger size={34} />}<T size="title" weight="heavy">badgr.me</T></View>
            {TABS.map((x) => (
              <Key key={x.id} label={x.label} role="tab" on={x.id === tab} tone="plain" onPress={() => goTab(x.id)} style={styles.sideKey} icon={x.icon} size="head" />
            ))}
          </View>
        )}
        <View style={styles.fill}>
          <View style={[styles.fill, wide && styles.column]}>
            {pages}
            <View ref={bar} onLayout={(e) => setBarTall(e.nativeEvent.layout.height)} style={[styles.bar, { backgroundColor: t.color.ground, borderTopColor: t.color.line, paddingBottom: wide ? 16 : Math.max(inset.bottom - 8, 4) }]}>
              {picked ? <Bulk ids={picked} /> : addKey && <View style={styles.slot}>{addKey}</View>}
              {!wide && (
                <View role="tablist" aria-label="Pages" style={styles.tabs}>
                  {TABS.map((x) => (
                    <Key key={x.id} label={x.label} role="tab" tone="plain" onPress={() => goTab(x.id)} style={styles.tab} on={undefined}>
                      <View style={[styles.mark, { width: 22, backgroundColor: x.id === tab ? t.color.stripe : 'transparent' }]} />
                      <Icon name={x.icon} size={23} color={x.id === tab ? t.color.text : t.color.quiet} solid={x.id === tab} />
                      <T size="small" weight={x.id === tab ? 'strong' : 'text'} ink={x.id === tab ? 'text' : 'quiet'} style={styles.tabText} maxFontSizeMultiplier={1.2} numberOfLines={1}>{x.label}</T>
                    </Key>
                  ))}
                </View>
              )}
            </View>
            <Toast bottom={barTall + 10} />
          </View>
        </View>
        {wide && covered && <View style={styles.right}><Overlays /></View>}
      </View>
      {!wide && covered && <View style={StyleSheet.absoluteFill} pointerEvents="box-none"><Overlays /><ToastOver /></View>}
      {ringing && <Ring />}
    </View>
  );
}

/** The same message, over a sheet, so an undo is never hidden behind one. */
function ToastOver() {
  const inset = useSafeAreaInsets();
  return <Toast bottom={inset.bottom + 84} />;
}

function Bulk({ ids }: { ids: readonly string[] }) {
  const t = useTheme();
  const { doc } = get();
  const [cat, setCat] = useState(false);
  // Only what's on the page: "All" of a search for milk mustn't throw out the rest.
  const query = useUi((u) => u.query) ?? '';
  const folded = useFolded();
  const now = useNow();
  const all = sections(doc, get().s, now, query).filter((x) => query || !folded.includes(x.id)).flatMap((x) => x.items);
  const end = () => setUi({ picked: null });
  const run = (f: () => void) => () => {
    f();
    end();
  };
  const cats = doc.categories.filter((c) => !c.deletedAt && c.scope === 'reminder');
  return (
    <View style={styles.bulk} role="toolbar" aria-label="What to do with the picked ones">
      <View style={styles.bulkTop}>
        <T weight="heavy" size="head" style={{ flex: 1 }}>{ids.length} picked</T>
        <Key label={ids.length === all.length ? 'None' : 'All'} tone="plain" size="small" onPress={() => setUi({ picked: ids.length === all.length ? null : all.map((r) => r.id) })} />
        <IconKey icon="close" label="Stop picking" onPress={end} />
      </View>
      {cat ? (
        <Chips label="Category" value={null} onChange={(id: string) => run(() => act(`${ids.length} filed`, (d, n) => ids.reduce((x, r) => editRow(x, 'reminders', r, (y) => ({ ...y, categoryId: id || null }), n), d)))()} options={[...cats.map((c) => ({ value: c.id, label: c.name, color: c.color })), { value: '', label: 'None' }]} />
      ) : (
        <View style={styles.bulkKeys}>
          <Key stacked icon="check" label="Done" onPress={run(() => done(ids))} style={styles.fill} />
          <Key stacked icon="snooze" label="Snooze" onPress={run(() => snooze(ids))} style={styles.fill} />
          <Key stacked icon="calendar" label="+1 day" onPress={() => shift(ids, 1440)} style={styles.fill} />
          <Key stacked icon="tag" label="File" onPress={() => setCat(true)} style={styles.fill} />
          <Key stacked icon="pause" label="Pause" onPress={run(() => pauseReminder(ids, true))} style={styles.fill} />
          <Key stacked icon="trash" label="Delete" tone="late" onPress={run(() => drop('reminders', ids))} style={[styles.fill, { backgroundColor: t.color.key }]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  off: { display: 'none' },
  across: { flexDirection: 'row' },
  side: { width: 220, borderRightWidth: 1, paddingHorizontal: 12, gap: 4 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 8, paddingBottom: 18 },
  sideKey: { justifyContent: 'flex-start', gap: 12 },
  column: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  right: { width: 460 },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
  slot: { paddingHorizontal: 14, paddingBottom: 4 },
  add: { minHeight: 52, justifyContent: 'flex-start', paddingHorizontal: 18, gap: 10 },
  tabs: { flexDirection: 'row' },
  tab: { flex: 1, flexDirection: 'column', gap: 1, paddingHorizontal: 0, paddingVertical: 4, minHeight: 52 },
  mark: { height: 3, borderRadius: 2, marginBottom: 3 },
  tabText: { fontSize: 11.5, lineHeight: 14 },
  bulk: { paddingHorizontal: 14, paddingBottom: 8, gap: 6 },
  bulkTop: { flexDirection: 'row', alignItems: 'center' },
  bulkKeys: { flexDirection: 'row', gap: 6 },
});
