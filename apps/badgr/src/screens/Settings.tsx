/** One page that keeps going down. Everything in the table is here, and nothing else is. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type HostInstance, type ScrollViewInstance } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  DEPTHS, GROUPS, KEYS, REGISTRY, addDays, appRules, atMinute, isChanged, line as voiceLine, iso, newReminder, preview, searchSettings, trash, underground,
  type Def, type Depth, type Group, type Key as SettingKey,
} from '@alarmed/core';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { act, open, setUi, useUi, type Simple } from '../state/ui';
import { eraseAll } from '../state/erase';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { Field, Fold, Key } from '../ui/kit';
import { T, Themed, useTheme } from '../ui/theme';
import { Header } from './Header';
import { SettingRow, isShown } from './SettingRow';

const HERE = process.env.EXPO_OS === 'web' ? 'web' : 'ios';
const LAYERS: readonly Depth[] = [1, 2, 3, 4, 5];
const inLayer = (depth: Depth): [Group, SettingKey[]][] => {
  const map = new Map<Group, SettingKey[]>();
  for (const k of KEYS) {
    const d = REGISTRY[k] as Def;
    if (d.depth === depth && isShown(k)) map.set(d.group, [...(map.get(d.group) ?? []), k]);
  }
  return [...map];
};
const SHORTCUTS: { kind: Simple; label: string; icon: IconName; on?: 'ios' }[] = [
  { kind: 'checkup', label: 'Check-up', icon: 'heart' },
  { kind: 'categories', label: 'Categories', icon: 'tag' },
  { kind: 'backups', label: 'Backups', icon: 'box' },
  { kind: 'trash', label: 'Trash', icon: 'trash' },
  { kind: 'sync', label: 'Sync', icon: 'sync' },
  { kind: 'apple', label: 'Import', icon: 'arrive', on: 'ios' },
  { kind: 'help', label: 'Help', icon: 'help' },
];

export function Settings() {
  const t = useTheme();
  const bag = use((x) => x.doc.settings);
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const [dug, setDug] = useState<Depth>(1);
  const scroll = useRef<ScrollViewInstance>(null);
  const jump = useUi((u) => u.jump);
  useEffect(() => {
    if (!jump) return;
    setMine(false);
    setQ((REGISTRY[jump as SettingKey] as Def | undefined)?.label ?? '');
    setUi({ jump: null });
  }, [jump]);
  const changed = KEYS.filter((k) => isChanged(bag, k) && isShown(k));
  const hits = useMemo(() => searchSettings(q, HERE), [q]);
  const flat = q.trim() ? hits : mine ? changed : null;
  const inTrash = use((x) => trash(x.doc).length);

  const undug = dug < 5 ? ((dug + 1) as Depth) : null;
  return (
    <View style={styles.fill}>
      <Header tab="settings" />
      <View style={[styles.find, { borderBottomColor: t.color.line }]}>
        <Field label="Find a setting" value={q} onChangeText={setQ} placeholder={`Find one of ${KEYS.filter(isShown).length} settings`} autoCorrect={false} autoCapitalize="none" returnKeyType="search" style={styles.fill} />
        {q ? <Key label="Clear" size="small" tone="plain" onPress={() => setQ('')} /> : changed.length > 0 && <Key label={`${changed.length} changed`} size="small" on={mine} onPress={() => setMine(!mine)} />}
      </View>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        {flat ? (
          <View style={styles.layer}>
            {flat.map((k) => {
              const d = REGISTRY[k] as Def;
              return <SettingRow key={k} id={k} from={`${DEPTHS[d.depth].name} › ${GROUPS[d.group]}`} />;
            })}
            {!flat.length && <View style={styles.none}><T size="title" weight="heavy">No setting for that.</T><T ink="quiet">Yet, anyway. There are {KEYS.length} others.</T></View>}
            {!q && changed.length > 0 && <Key label="Put them all back" icon="reopen" tone="ghost" style={{ marginTop: 18 }} onPress={() => { resetAll(changed); setMine(false); }} />}
          </View>
        ) : (
          <>
            <View style={styles.short}>
              {SHORTCUTS.filter((x) => !x.on || x.on === HERE).map((x) => (
                <View key={x.kind} style={styles.shortCell}><Key label={x.kind === 'trash' && inTrash ? `Trash (${inTrash})` : x.label} icon={x.icon} stacked onPress={() => open({ kind: x.kind })} /></View>
              ))}
            </View>
            {LAYERS.filter((d) => d <= dug).map((d) => <Layer key={d} depth={d} last={d === dug} />)}
            {undug ? (
              <Themed value={underground(t, undug)}>
                <Dig depth={undug} above={underground(t, dug).color.ground} onPress={() => setDug(undug)} />
              </Themed>
            ) : <Themed value={underground(t, 5)}><Bottom onUp={() => { scroll.current?.scrollTo({ y: 0, animated: !t.motion.still }); setDug(1); }} /></Themed>}
          </>
        )}
      </ScrollView>
    </View>
  );
}
export function resetAll(keys: readonly SettingKey[]): void {
  act(`${keys.length} ${keys.length === 1 ? 'setting' : 'settings'} put back`, (d, now) => {
    const values = { ...d.settings.values };
    const at = { ...d.settings.at };
    for (const k of keys) {
      delete values[k];
      at[k] = iso(now);
    }
    return { ...d, settings: { values, at } };
  });
}

/** Where one layer of earth meets the next. */
function Edge({ above }: { above: string }) {
  return (
    <Svg width="100%" height={16} viewBox="0 0 400 16" preserveAspectRatio="none" aria-hidden style={{ marginBottom: -1 }}>
      <Path d="M0 0H400V7C372 14 350 3 322 8C296 13 282 5 250 9C214 14 200 4 164 8C132 12 112 4 84 9C52 14 30 5 0 10Z" fill={above} />
    </Svg>
  );
}

function Dig({ depth, above, onPress }: { depth: Depth; above: string; onPress: () => void }) {
  const t = useTheme();
  const n = KEYS.filter((k) => (REGISTRY[k] as Def).depth === depth && isShown(k)).length;
  return (
    <View style={{ backgroundColor: t.color.ground, flexGrow: 1 }}>
      <Edge above={above} />
      <Pressable role="button" aria-label={`${DEPTHS[depth].dig}, ${n} more settings`} onPress={onPress} testID={`dig-${depth}`} style={({ pressed }) => [styles.dig, pressed && { opacity: 0.7 }]}>
        {t.face && <Badger size={46} level={[0, 0, 1, 3, 5, 8][depth]} />}
        <View style={styles.fill}>
          <T size="title" weight="heavy">{DEPTHS[depth].dig}</T>
          <T size="small" ink="quiet">{n} more down here</T>
        </View>
        <Icon name="chevron" size={24} color={t.color.text} />
      </Pressable>
    </View>
  );
}
function Layer({ depth, last }: { depth: Depth; last: boolean }) {
  const top = useTheme();
  const t = underground(top, depth);
  const me = useRef<HostInstance>(null);
  const [first] = useState(depth);
  useEffect(() => {
    if (first === 1 || !last) return;
    // Bring what was just dug up into view.
    const el = me.current as unknown as { scrollIntoView?: (o: object) => void } | null;
    el?.scrollIntoView?.({ behavior: top.motion.still ? 'auto' : 'smooth', block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const groups = useMemo(() => inLayer(depth), [depth]);
  return (
    <Themed value={t}>
      <View ref={me} style={{ backgroundColor: t.color.ground }}>
        {depth > 1 && <Edge above={underground(top, (depth - 1) as Depth).color.ground} />}
        <View style={styles.layer}>
          <View style={styles.layerHead}>
            <T size="title" weight="heavy" role="heading" aria-level={2}>{DEPTHS[depth].name}</T>
            <T ink="quiet">{DEPTHS[depth].line}</T>
          </View>
          {groups.map(([g, keys]) => (depth === 1 ? <View key={g}>{keys.map((k) => <SettingRow key={k} id={k} />)}<Hint group={g} depth={depth} /></View> : <GroupFold key={g} group={g} keys={keys} depth={depth} alone={groups.length === 1} />))}
        </View>
      </View>
    </Themed>
  );
}

function GroupFold({ group, keys, depth, alone }: { group: Group; keys: SettingKey[]; depth: Depth; alone: boolean }) {
  const t = useTheme();
  const bag = use((x) => x.doc.settings);
  const [isOpen, setOpen] = useState(alone);
  const changed = keys.filter((k) => isChanged(bag, k)).length;
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: t.color.line }}>
      <Pressable role="button" aria-expanded={isOpen} aria-label={`${GROUPS[group]}, ${keys.length} settings`} onPress={() => setOpen(!isOpen)} testID={`group-${depth}-${group}`} style={styles.groupHead}>
        <View style={styles.fill}>
          <T size="head" weight="heavy">{GROUPS[group]}{changed ? <T size="small" weight="strong" ink="accent">{`  ${changed} changed`}</T> : null}</T>
          {!isOpen && <T size="small" ink="quiet" numberOfLines={1}>{keys.map((k) => REGISTRY[k].label).join(', ')}</T>}
        </View>
        <View style={{ transform: [{ rotate: isOpen ? '180deg' : '0deg' }] }}><Icon name="chevron" size={20} color={t.color.quiet} /></View>
      </Pressable>
      <Fold open={isOpen}>
        <View style={styles.groupBody}>
          {keys.map((k) => <SettingRow key={k} id={k} />)}
          <Hint group={group} depth={depth} />
        </View>
      </Fold>
    </View>
  );
}

/** What the settings above add up to, from the same code that sets the alarms. */
function Hint({ group, depth }: { group: Group; depth: Depth }) {
  const s = useSettings();
  const now = useNow();
  let text = '';
  if (group === 'nag') text = `A reminder for 9:00 tomorrow: ${lower(preview(newReminder(now, { dueAt: iso(atMinute(addDays(now, 1), 540)) }), s, now, 5).sentence)}.`;
  if (group === 'voice' && depth === 1) text = `“${voiceLine(0, s)}” … “${voiceLine(6, s)}”`;
  if (group === 'quiet' && s['quiet.on']) text = `Something at midnight: ${lower(preview(newReminder(now, { dueAt: iso(atMinute(addDays(now, 1), 0)) }), s, now, 2).sentence)}.`;
  return text ? <T size="small" ink="quiet" style={{ paddingVertical: 10 }} aria-live="polite">{text}</T> : null;
}
const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1).replace(/\.$/, '');

function Bottom({ onUp }: { onUp: () => void }) {
  const t = useTheme();
  const s = useSettings();
  const bag = use((x) => x.doc.settings);
  const [sure, setSure] = useState('');
  const all = KEYS.filter((k) => isChanged(bag, k));
  return (
    <View style={{ backgroundColor: t.color.ground, flexGrow: 1 }}>
      <View style={[styles.layer, { gap: 10, paddingTop: 22 }]}>
        {appRules(s).showQueue && <Key label="The alarm queue" icon="queue" onPress={() => open({ kind: 'queue' })} />}
        <Key label={all.length ? `Put all ${all.length} settings back` : 'Every setting is as it came'} icon="reopen" disabled={!all.length} onPress={() => resetAll(all)} />
        <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: t.color.line, marginTop: 14, paddingTop: 16 }}>
          <T size="head" weight="heavy">Erase everything</T>
          <T size="small" ink="quiet">Every reminder, timer, place, backup and setting on this device. There is no undo for this one. Type ERASE to mean it.</T>
          <View style={styles.erase}>
            <Field label="Type ERASE" value={sure} onChangeText={setSure} autoCapitalize="characters" autoCorrect={false} placeholder="ERASE" style={styles.fill} />
            <Key label="Erase it all" tone="late" style={{ backgroundColor: t.color.key }} disabled={sure.trim() !== 'ERASE'} onPress={() => { setSure(''); void eraseAll(); }} />
          </View>
        </View>
        <View style={styles.floor}>
          {t.face && <Badger size={120} level={8} />}
          <T size="head" weight="heavy">You’ve reached the badger.</T>
          <T ink="quiet">There’s nothing below this. Go outside.</T>
          <Key label="Back to the surface" icon="up" tone="ghost" onPress={onUp} style={{ marginTop: 8 }} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  find: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  short: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 13, paddingTop: 12, paddingBottom: 6 },
  shortCell: { width: '33.333%', padding: 3 },
  layer: { paddingHorizontal: 18, paddingBottom: 22 },
  layerHead: { paddingTop: 14, paddingBottom: 6 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  groupBody: { paddingLeft: 2, paddingBottom: 6 },
  dig: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 24, minHeight: 84 },
  none: { paddingTop: 40, gap: 6 },
  erase: { flexDirection: 'row', gap: 8 },
  floor: { alignItems: 'center', paddingTop: 34, paddingBottom: 20, gap: 4 },
});
