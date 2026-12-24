import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { dropFirst, keepFirst } from './device/first';
import { paint, useKeys } from './device/modal';
import { get, use, useSettings } from './state/store';
import { act, getUi, goTab, page, setUi, undoNow, useFolded, useUi, type Tab } from './state/ui';
import { edit as editRow, isLive, lateCount, sections, viewTimer } from '@alarmed/core';
import { useNow } from './state/clock';
import { done, drop, pauseReminder, shift, snooze } from './state/do';
import { Badger } from './ui/Badger';
import type { IconName } from './ui/icons';
import { Icon } from './ui/Icon';
import { Chips, IconKey, Key, Strip } from './ui/kit';
import { EDGE, RAIL, useColumns } from './ui/Stripe';
import { Toast } from './ui/Toast';
import { T, useSmall, useTheme, useVast, useWide } from './ui/theme';
import { Reminders } from './screens/Reminders';
import { Places } from './screens/Places';
import { Timers } from './screens/Timers';
import { Settings } from './screens/Settings';
import { Board } from './screens/Board';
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
  if (tab === 'reminders') page.addReminder();
  if (tab === 'places') page.addReminder({ dueAt: null, anchorAt: null, slotAt: null }, 'place');
  if (tab === 'timers') page.addTimer();
}

export function Shell() {
  const t = useTheme();
  const s = useSettings();
  const wide = useWide();
  const vast = useVast();
  const cols = useColumns();
  const size = useWindowDimensions();
  const width = Math.min(size.width, 720);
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
  useLayoutEffect(() => {
    if (ready) dropFirst();
  }, [ready]);
  useEffect(() => {
    if (!ready || covered || ringing) return undefined;
    const id = setTimeout(() => keepFirst(t), 1_200);
    return () => clearTimeout(id);
  }, [ready, covered, ringing, t, size.width, size.height]);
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
    if (key === '?') return page.open({ kind: 'help' });
    const i = Number(key) - 1;
    return TABS[i] ? goTab(TABS[i].id) : undefined;
  });

  if (!ready) return <View style={{ flex: 1, backgroundColor: t.color.ground }} />;
  const now = TABS.find((x) => x.id === tab) as (typeof TABS)[number];
  // On its side, an iPhone has its camera where a line begins. The bars still run from edge to edge.
  const sides = { paddingLeft: inset.left, paddingRight: inset.right };
  const addKey = now.add ? (
    // The plus stands on the stripe, and the words line up with the titles.
    <Key label={now.add} tone="accent" onPress={() => add(tab)} style={[styles.add, { borderRadius: 0, paddingLeft: EDGE + cols.time - 2 + (wide ? 0 : inset.left) }]} testID="add">
      <Icon name="plus" size={RAIL + 4} color={t.color.onFill} />
      <T size="title" weight="label" color={t.color.onFill} numberOfLines={1} style={[styles.addText, { fontSize: Math.min(t.type.title * t.labelScale, 33, width * 0.073) }]}>{now.add}</T>
    </Key>
  ) : null;
  const pages = (
    <View style={[styles.fill, !wide && sides]}>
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
      <View style={[styles.fill, wide && [styles.across, sides]]} aria-hidden={hideBehind || undefined}>
        {wide && (
          <View role="navigation" style={[styles.side, { borderRightColor: t.color.line, paddingTop: inset.top + 20 }]}>
            <View style={styles.name}>{t.face && <Badger size={34} />}<T size="title" weight="label" style={{ fontSize: Math.min(t.type.title * t.labelScale, 32) }}>badgr.me</T></View>
            <View role="tablist" aria-label="Pages">{TABS.map((x) => <SideKey key={x.id} tab={x} on={x.id === tab} />)}</View>
          </View>
        )}
        <View style={styles.fill}>
          <View style={[styles.fill, wide && styles.column, vast && styles.mid]}>
            {pages}
            <View ref={bar} onLayout={(e) => setBarTall(e.nativeEvent.layout.height)} style={{ backgroundColor: t.color.ground }}>
              {picked ? <View style={!wide && sides}><Bulk ids={picked} /></View> : addKey}
              {!wide && (
                <View role="tablist" aria-label="Pages" style={[styles.tabs, sides, { borderTopColor: t.color.edge }]}>
                  {TABS.map((x, i) => <TabKey key={x.id} tab={x} on={x.id === tab} first={i === 0} foot={Math.max(0, inset.bottom - 12)} />)}
                </View>
              )}
            </View>
            <Toast bottom={barTall} />
          </View>
        </View>
        {wide && (covered || vast) && <View style={styles.right}>{covered ? <Overlays /> : <Board />}</View>}
      </View>
      {!wide && covered && <View style={StyleSheet.absoluteFill} pointerEvents="box-none"><Overlays /><ToastOver /></View>}
      {ringing && <Ring />}
    </View>
  );
}

/** A word, and how many of them want you: late in one colour, running in the other. */
function useCount(tab: Tab): { n: number; late: boolean } {
  const now = useNow();
  const doc = use((x) => x.doc);
  if (tab === 'reminders') return { n: lateCount(doc, now), late: true };
  if (tab === 'timers') return { n: doc.timers.filter((x) => isLive(x) && ['running', 'waiting'].includes(viewTimer(x, now).state)).length, late: false };
  return { n: 0, late: false };
}
function TabKey({ tab, on, first, foot }: { tab: (typeof TABS)[number]; on: boolean; first: boolean; foot: number }) {
  const t = useTheme();
  const small = useSmall();
  const { n, late } = useCount(tab.id);
  const count = n ? `, ${n} ${late ? 'late' : 'going'}` : '';
  return (
    <Key label={tab.label} say={`${tab.label}${count}`} role="tab" tone="plain" on={on} onPress={() => goTab(tab.id)} style={[styles.tab, { borderRadius: 0, paddingBottom: 6 + foot, minHeight: 54 + foot, borderColor: t.color.edge }, !first && { borderLeftWidth: 1 }]}>
      <T weight="label" color={on ? t.color.ground : t.color.quiet} maxFontSizeMultiplier={1.15} numberOfLines={1} style={[styles.tabText, { fontSize: Math.min(t.type.body * t.labelScale, small ? 15 : 19) }]}>{tab.label}</T>
      {n > 0 && <T weight="digits" size="head" color={on ? t.color.ground : late ? t.color.late : t.color.accent} maxFontSizeMultiplier={1.15} style={{ fontSize: Math.min(t.type.head * 1.1, 20) }}>{n}</T>}
    </Key>
  );
}

function SideKey({ tab, on }: { tab: (typeof TABS)[number]; on: boolean }) {
  const t = useTheme();
  const { n, late } = useCount(tab.id);
  const ink = on ? t.color.ground : t.color.text;
  return (
    <Key label={tab.label} say={`${tab.label}${n ? `, ${n} ${late ? 'late' : 'going'}` : ''}`} role="tab" on={on} tone="plain" onPress={() => goTab(tab.id)} style={[styles.sideKey, { borderRadius: 0 }]}>
      <Icon name={tab.icon} size={20} color={ink} />
      <T weight="label" size="head" color={ink} style={styles.fill}>{tab.label}</T>
      {n > 0 && <T weight="digits" size="time" color={on ? ink : late ? t.color.late : t.color.accent}>{n}</T>}
    </Key>
  );
}

/** The same message, over a sheet, so an undo is never hidden behind one. */
function ToastOver() {
  const inset = useSafeAreaInsets();
  return <Toast bottom={Math.max(0, inset.bottom - 10) + 63} />;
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
    <View style={{ borderTopWidth: 3, borderTopColor: t.color.stripe }} role="toolbar" aria-label="What to do with the picked ones">
      <View style={styles.bulkTop}>
        <T weight="label" size="head" style={{ flex: 1 }}>{ids.length} picked</T>
        <Key label={ids.length === all.length ? 'None' : 'All'} tone="plain" size="small" onPress={() => setUi({ picked: ids.length === all.length ? null : all.map((r) => r.id) })} />
        <IconKey icon="close" label="Stop picking" onPress={end} />
      </View>
      {cat ? (
        <View style={styles.bulkCats}><Chips label="Category" value={null} onChange={(id: string) => run(() => act(`${ids.length} filed`, (d, n) => ids.reduce((x, r) => editRow(x, 'reminders', r, (y) => ({ ...y, categoryId: id || null }), n), d)))()} options={[...cats.map((c) => ({ value: c.id, label: c.name, color: c.color })), { value: '', label: 'None' }]} /></View>
      ) : (
        <Strip flush style={{ borderBottomWidth: 0 }}>
          <Key stacked icon="check" label="Done" onPress={run(() => done(ids))} />
          <Key stacked icon="snooze" label="Snooze" onPress={run(() => snooze(ids))} />
          <Key stacked icon="calendar" label="+1 day" onPress={() => shift(ids, 1440)} />
          <Key stacked icon="tag" label="File" onPress={() => setCat(true)} />
          <Key stacked icon="pause" label="Pause" onPress={run(() => pauseReminder(ids, true))} />
          <Key stacked icon="trash" label="Delete" tone="late" onPress={run(() => drop('reminders', ids))} />
        </Strip>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  off: { display: 'none' },
  across: { flexDirection: 'row' },
  side: { width: 220, borderRightWidth: 1 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingBottom: 18 },
  sideKey: { justifyContent: 'flex-start', gap: 12, minHeight: 52, paddingHorizontal: 20 },
  // Against the left, so that a panel opening beside it doesn't push it along.
  column: { width: '100%', maxWidth: 720 },
  mid: { alignSelf: 'center' },
  right: { width: 460 },
  add: { minHeight: 58, justifyContent: 'flex-start', gap: 0 },
  addText: { marginLeft: 2 },
  tabs: { flexDirection: 'row', borderTopWidth: 1 },
  tab: { flex: 1, gap: 5, paddingHorizontal: 0, paddingTop: 6 },
  tabText: { flexShrink: 1 },
  bulkTop: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6, minHeight: 50 },
  bulkCats: { paddingHorizontal: 16, paddingBottom: 12 },
});
