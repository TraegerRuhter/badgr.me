import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { atPlaces, isLive, sayDistance, type Reminder } from '@alarmed/core';
import { askWhere, wherePermission, type WherePermission } from '../device/position';
import { openPhoneSettings } from '../device/notify';
import { arm } from '../state/watch';
import { done } from '../state/do';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { page, useUi } from '../state/ui';
import { usesMiles } from '../device/locale';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import { IconKey, Key } from '../ui/kit';
import { Map } from '../ui/Map';
import { ShowCtx, useShow } from '../ui/show';
import { EDGE, RAIL, Stripe, useColumns } from '../ui/Stripe';
import { useToastRoom } from '../ui/Toast';
import { T, useTheme } from '../ui/theme';
import { Header } from './Header';
import { Row } from './Row';

const WEB = process.env.EXPO_OS === 'web';

export function Places() {
  const room = useToastRoom();
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const now = useNow();
  const cols = useColumns();
  const query = useUi((u) => u.query) ?? '';
  const covered = useUi((u) => u.overlays.length);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [may, setMay] = useState<WherePermission | null>(null);
  const list = useRef<ScrollViewInstance>(null);
  const { frame, show, watch } = useShow(useCallback((y, animated) => list.current?.scrollTo({ y, animated }), []));
  useEffect(() => {
    void wherePermission().then(setMay);
  }, [covered]);
  const groups = atPlaces(doc, query);
  const places = doc.places.filter(isLive);
  const onDone = useCallback((r: Reminder) => done([r.id]), []);
  const waiting = doc.reminders.some((r) => isLive(r) && r.place && !r.completedAt);

  return (
    <View style={styles.fill}>
      <Header tab="places" />
      <View ref={frame} style={styles.fill}><ShowCtx value={show}><ScrollView ref={list} {...watch} contentContainerStyle={{ paddingBottom: 28 + room }} keyboardShouldPersistTaps="handled">
        {places.some((p) => !p.unplaced) && !query && (
          <Map places={places} fit={places.map((p) => `${p.id}${p.lat}${p.lng}${p.radius}`).join()} style={styles.map} onPick={(id) => { const p = places.find((x) => x.id === id); if (p) page.open({ kind: 'place', draft: p, isNew: false }); }} />
        )}
        {waiting && may !== null && may !== 'always' && (
          <View style={[styles.ask, { borderBottomColor: t.color.line }]}>
            <Icon name="here" size={22} color={t.color.accent} />
            <T size="small" style={styles.fill}>
              {may === 'open' ? (WEB ? 'Works while badgr.me is open. For the rest, it needs the phone app with location set to Always.' : 'Works while badgr.me is open. For the rest of the day, set location to Always in the phone’s Settings.') : may === 'no' ? 'Location is switched off for badgr.me, so places can’t ring.' : may === 'never' ? 'This browser can’t tell badgr.me where you are.' : 'badgr.me doesn’t know where you are yet.'}
            </T>
            {may === 'ask' && <Key label="Let it" size="small" onPress={() => void askWhere().then((x) => { setMay(x); arm(0); })} />}
            {(may === 'no' || may === 'open') && !WEB && <Key label="Settings" size="small" onPress={openPhoneSettings} />}
          </View>
        )}
        {groups.map((g) => {
          const p = places.find((x) => x.id === g.placeId);
          if (query && !g.items.length) return null;
          return (
            <View key={g.placeId ?? 'lost'}>
              <View style={[styles.head, { paddingLeft: EDGE }]}>
                <View style={{ width: cols.time }} />
                <Stripe />
                <Pressable role="button" aria-label={p ? `Edit ${p.name}` : 'Place deleted'} disabled={!p} onPress={() => p && page.open({ kind: 'place', draft: p, isNew: false })} style={styles.name}>
                  <T size="head" weight="label" role="heading" aria-level={2} numberOfLines={1} style={{ fontSize: t.type.head * t.labelScale * 1.12 }} ink={p?.unplaced || !p ? 'late' : 'text'}>{p ? p.name || 'Unnamed' : 'Their place was deleted'}</T>
                  {p && <T size="small" ink={p.unplaced ? 'late' : 'quiet'} numberOfLines={1}>{p.unplaced ? 'Needs a pin before it can ring' : [`Within ${sayDistance(p.radius, s, usesMiles)}`, p.address].filter(Boolean).join(' · ')}</T>}
                </Pressable>
                <View pointerEvents="none" style={[styles.rule, { left: EDGE + cols.time + RAIL + 4, backgroundColor: p?.unplaced || !p ? t.color.late : t.color.stripe }]} />
                {p && <IconKey icon="plus" label={`New reminder at ${p.name}`} color={t.color.quiet} onPress={() => page.addReminder({ dueAt: null, anchorAt: null, slotAt: null, place: { placeId: p.id, trigger: 'arrive', again: false, firedAt: null } })} />}
              </View>
              {g.items.map((r) => (
                <Row key={r.id} r={r} now={now} categories={doc.categories} expanded={expanded === r.id} onExpand={setExpanded} picked={null} onDone={onDone} place={r.place ? { trigger: r.place.trigger, fired: r.place.firedAt !== null } : undefined} plainDay />
              ))}
            </View>
          );
        })}
        {groups.length > 0 && <View style={{ height: 28, flexDirection: 'row', paddingLeft: EDGE + cols.time }}><Stripe end="bottom" /></View>}
        {!places.length && (
          <View style={{ marginLeft: cols.title + 8, paddingTop: 40, paddingRight: 20, gap: 6 }}>
            {t.face && <Badger size={112} />}
            <T size="title" weight="label">Some things only matter somewhere.</T>
            <T ink="quiet">Eggs at the store. Keys when you leave home.</T>
          </View>
        )}
        {!query && <Key label="Add a place" icon="pin" onPress={() => page.addPlace()} style={{ marginHorizontal: 16, marginTop: 14 }} />}
      </ScrollView></ShowCtx></View>
    </View>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  map: { height: 230 },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 8, minHeight: 52, borderBottomWidth: 1 },
  head: { flexDirection: 'row', alignItems: 'stretch', minHeight: 56, paddingRight: 6 },
  rule: { position: 'absolute', right: 0, bottom: 0, height: 3 },
  name: { flex: 1, justifyContent: 'flex-end', paddingBottom: 8, paddingTop: 12, paddingLeft: 4 },
});
