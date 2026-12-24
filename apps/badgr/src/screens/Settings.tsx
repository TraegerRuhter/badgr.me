/** One page that keeps going down. Everything in the table is here, and nothing else is. */
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type HostInstance, type ScrollViewInstance } from 'react-native';
import {
  DEPTHS, GROUPS, KEYS, REGISTRY, addDays, appRules, atMinute, isChanged, line as voiceLine, iso, newReminder, preview, searchSettings, stampAfter, trash, underground,
  type Def, type Depth, type Group, type Key as SettingKey,
} from '@alarmed/core';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { act, page, setUi, type Simple, useUi } from '../state/ui';
import { eraseAll } from '../state/erase';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { Field, Fold, Key, Strip } from '../ui/kit';
import { useToastRoom } from '../ui/Toast';
import { ShowCtx, useShow } from '../ui/show';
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
  { kind: 'move', label: 'Move', icon: 'share' },
  { kind: 'apple', label: 'Import', icon: 'arrive', on: 'ios' },
  { kind: 'help', label: 'Help', icon: 'help' },
];

export function Settings() {
  const room = useToastRoom();
  const t = useTheme();
  const bag = use((x) => x.doc.settings);
  const q = useUi((u) => u.settingQuery);
  const setQ = (settingQuery: string) => setUi({ settingQuery });
  const [mine, setMine] = useState(false);
  const [dug, setDug] = useState<Depth>(1);
  const scroll = useRef<ScrollViewInstance>(null);
  const { frame, show, watch } = useShow(useCallback((y, animated) => scroll.current?.scrollTo({ y, animated }), []));
  const changed = KEYS.filter((k) => isChanged(bag, k) && isShown(k));
  // Put back the last one by hand and there's no such list any more, nor a button to leave it by.
  if (mine && !changed.length) setMine(false);
  const hits = useMemo(() => searchSettings(q, HERE), [q]);
  const flat = q.trim() ? hits : mine && changed.length ? changed : null;
  const inTrash = use((x) => trash(x.doc).length);

  const undug = dug < 5 ? ((dug + 1) as Depth) : null;
  return (
    <View style={styles.fill}>
      <Header tab="settings" />
      <View style={[styles.find, { borderBottomColor: t.color.line }]}>
        <Field label="Find a setting" value={q} onChangeText={setQ} placeholder={`Find one of ${KEYS.filter(isShown).length} settings`} autoCorrect={false} autoCapitalize="none" returnKeyType="search" style={styles.fill} />
        {q ? <Key label="Clear" size="small" tone="plain" onPress={() => setQ('')} /> : changed.length > 0 && <Key label={`${changed.length} changed`} size="small" on={mine} onPress={() => setMine(!mine)} />}
      </View>
      <View ref={frame} style={styles.fill}><ShowCtx value={show}><ScrollView ref={scroll} {...watch} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingBottom: room }}>
        {flat ? (
          <View style={styles.layer}>
            {flat.map((k) => {
              const d = REGISTRY[k] as Def;
              return <SettingRow key={k} id={k} from={`${DEPTHS[d.depth].name} › ${GROUPS[d.group]}`} />;
            })}
            {!flat.length && <View style={styles.none}><T size="title" weight="label">No setting for that.</T><T ink="quiet">Yet, anyway. There are {KEYS.filter(isShown).length} others.</T></View>}
            {!q && changed.length > 0 && <Key label="Put them all back" icon="reopen" style={{ marginTop: 18 }} onPress={() => { resetAll(changed); setMine(false); }} />}
          </View>
        ) : (
          <>
            <Strip flush cols={4} label="Tools">
              {SHORTCUTS.filter((x) => !x.on || x.on === HERE).map((x) => (
                <Key key={x.kind} label={x.kind === 'trash' && inTrash ? `Trash (${inTrash})` : x.label} icon={x.icon} stacked onPress={() => page.open({ kind: x.kind })} style={styles.tool} />
              ))}
            </Strip>
            {LAYERS.filter((d) => d <= dug).map((d) => <Layer key={d} depth={d} last={d === dug} onDug={(y) => scroll.current?.scrollTo({ y, animated: !t.motion.still })} />)}
            {undug ? (
              <Themed value={underground(t, undug)}>
                <Dig depth={undug} onPress={() => setDug(undug)} />
              </Themed>
            ) : <Themed value={underground(t, 5)}><Bottom onUp={() => { scroll.current?.scrollTo({ y: 0, animated: !t.motion.still }); setDug(1); }} /></Themed>}
          </>
        )}
      </ScrollView></ShowCtx></View>
    </View>
  );
}
export function resetAll(keys: readonly SettingKey[]): void {
  act(`${keys.length} ${keys.length === 1 ? 'setting' : 'settings'} put back`, (d, now) => {
    const values = { ...d.settings.values };
    const at = { ...d.settings.at };
    for (const k of keys) {
      delete values[k];
      at[k] = stampAfter(now, at[k]);
    }
    return { ...d, settings: { values, at } };
  });
}

function Dig({ depth, onPress }: { depth: Depth; onPress: () => void }) {
  const t = useTheme();
  const n = KEYS.filter((k) => (REGISTRY[k] as Def).depth === depth && isShown(k)).length;
  return (
    <View style={{ backgroundColor: t.color.ground, flexGrow: 1, borderTopWidth: 3, borderTopColor: t.color.stripe }}>
      <Pressable role="button" aria-label={`${DEPTHS[depth].dig}, ${n} more settings`} onPress={onPress} testID={`dig-${depth}`} style={({ pressed }) => [styles.dig, pressed && { opacity: 0.7 }]}>
        {t.face && <Badger size={46} level={[0, 0, 1, 3, 5, 8][depth]} />}
        <View style={styles.fill}>
          <T size="title" weight="label">{DEPTHS[depth].dig}</T>
          <T size="small" ink="quiet">{n} more down here</T>
        </View>
        <Icon name="chevron" size={24} color={t.color.text} />
      </Pressable>
    </View>
  );
}
function Layer({ depth, last, onDug }: { depth: Depth; last: boolean; onDug: (y: number) => void }) {
  const top = useTheme();
  const t = underground(top, depth);
  /** Just dug up: bring it into view, once. */
  const fresh = useRef(last && depth > 1);
  const groups = useMemo(() => inLayer(depth), [depth]);
  return (
    <Themed value={t}>
      <View
        style={{ backgroundColor: t.color.ground }}
        onLayout={(e) => {
          if (fresh.current) onDug(e.nativeEvent.layout.y);
          fresh.current = false;
        }}
      >
        {depth > 1 && <View style={{ height: 3, backgroundColor: t.color.stripe }} />}
        <View style={styles.layer}>
          <View style={styles.layerHead}>
            <T size="title" weight="label" role="heading" aria-level={2}>{DEPTHS[depth].name}</T>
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
  const top = useRef<HostInstance>(null);
  const changed = keys.filter((k) => isChanged(bag, k)).length;
  return (
    <View ref={top} style={{ borderBottomWidth: 1, borderBottomColor: t.color.line }}>
      <Pressable role="button" aria-expanded={isOpen} aria-label={`${GROUPS[group]}, ${keys.length} settings`} onPress={() => setOpen(!isOpen)} testID={`group-${depth}-${group}`} style={styles.groupHead}>
        <View style={styles.fill}>
          <T size="head" weight="label">{GROUPS[group]}{changed ? <T size="small" weight="strong" ink="accent">{`  ${changed} changed`}</T> : null}</T>
          {!isOpen && <T size="small" ink="quiet" numberOfLines={1}>{keys.map((k) => REGISTRY[k].label).join(', ')}</T>}
        </View>
        <View style={{ transform: [{ rotate: isOpen ? '180deg' : '0deg' }] }}><Icon name="chevron" size={20} color={t.color.quiet} /></View>
      </Pressable>
      <Fold open={isOpen} top={top}>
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
        {appRules(s).showQueue && <Key label="The alarm queue" icon="queue" onPress={() => page.open({ kind: 'queue' })} />}
        <Key label={all.length ? `Put all ${all.length} settings back` : 'Every setting is as it came'} icon="reopen" disabled={!all.length} onPress={() => resetAll(all)} />
        <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: t.color.line, marginTop: 14, paddingTop: 16 }}>
          <T size="head" weight="label">Erase everything</T>
          <T size="small" ink="quiet">Every reminder, timer, place, backup and setting on this device. There is no undo for this one. Type ERASE to mean it.</T>
          <View style={styles.erase}>
            <Field label="Type ERASE" value={sure} onChangeText={setSure} autoCapitalize="characters" autoCorrect={false} placeholder="ERASE" style={styles.fill} />
            <Key label="Erase it all" tone="late" disabled={sure.trim() !== 'ERASE'} onPress={() => { setSure(''); void eraseAll(); }} />
          </View>
        </View>
        <View style={styles.floor}>
          {t.face && <Badger size={120} level={8} />}
          <T size="head" weight="label">You’ve reached the badger.</T>
          <T ink="quiet">There’s nothing below this. Go outside.</T>
          <Key label="Back to the surface" icon="up" onPress={onUp} style={{ marginTop: 8 }} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  find: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  tool: { minHeight: 64 },
  layer: { paddingHorizontal: 18, paddingBottom: 22 },
  layerHead: { paddingTop: 14, paddingBottom: 6 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  groupBody: { paddingLeft: 2, paddingBottom: 6 },
  dig: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 20, minHeight: 84 },
  none: { paddingTop: 40, gap: 6 },
  erase: { flexDirection: 'row', gap: 8 },
  floor: { alignItems: 'center', paddingTop: 34, paddingBottom: 20, gap: 4 },
});
