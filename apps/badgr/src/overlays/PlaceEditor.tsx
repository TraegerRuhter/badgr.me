import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { REGISTRY, isLive, put, readDistance, sayDistance, step, type Place } from '@alarmed/core';
import { nameOf, searchPlaces, whereAmI, type Found } from '../device/position';
import { usesMiles } from '../device/locale';
import { drop } from '../state/do';
import { use, useSettings } from '../state/store';
import { act, open, say } from '../state/ui';
import { Field, Key, Stepper } from '../ui/kit';
import { Line } from '../ui/parts';
import { Map } from '../ui/Map';
import { Sheet } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';

const RADIUS = REGISTRY['places.radius'];

export function PlaceEditor({ draft: from, base = from, isNew, then, onClose, under }: { draft: Place; base?: Place; isNew: boolean; then?: (id: string) => void; onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const [p, setP] = useState(from);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<'search' | 'here' | null>(null);
  const [found, setFound] = useState<Found[] | null>(null);
  const [trouble, setTrouble] = useState('');
  const [fit, setFit] = useState(0);
  const waiting = use((x) => x.doc.reminders.filter((r) => isLive(r) && !r.completedAt && r.place?.placeId === from.id).length);

  const pinTo = async (at: { lat: number; lng: number }, known?: Found) => {
    setTrouble('');
    setP((x) => ({ ...x, ...at, unplaced: false, address: known?.address ?? '', name: x.name || known?.name || '' }));
    if (!known) {
      const address = await nameOf(at.lat, at.lng);
      if (address) setP((x) => (x.lat === at.lat && x.lng === at.lng ? { ...x, address, name: x.name || address.split(',')[0] } : x));
    }
  };
  const search = async () => {
    if (!q.trim()) return;
    setBusy('search');
    setTrouble('');
    try {
      const hits = await searchPlaces(q.trim());
      setFound(hits);
      if (!hits.length) setTrouble(`Nothing found for “${q.trim()}”. Try a street and a town.`);
    } catch {
      setTrouble('The search didn’t answer. You can still tap the map.');
    }
    setBusy(null);
  };
  const here = async () => {
    setBusy('here');
    const at = await whereAmI();
    setBusy(null);
    if (!at) return setTrouble('Couldn’t find out where you are. Check that badgr.me may use your location.');
    await pinTo(at);
    setFit((n) => n + 1);
  };
  const save = () => {
    const name = p.name.trim() || p.address.split(',')[0] || 'Place';
    act(`${name} saved`, (d, now) => put(d, 'places', { ...p, name }, now));
    onClose();
    then?.(p.id);
  };
  const leave = () => {
    onClose();
    if (JSON.stringify(p) === JSON.stringify(base)) return;
    say(isNew ? 'Thrown away.' : 'Changes thrown away.', { action: { label: 'Bring it back', run: () => open({ kind: 'place', isNew, base, then, draft: p }) } });
  };
  return (
    <Sheet title={isNew ? 'New place' : 'Edit place'} onClose={leave} under={under} footer={(small) => <Key label="Save" tone="accent" size={small ? 'body' : 'head'} weight="heavy" disabled={p.unplaced} onPress={save} style={small ? undefined : { flex: 1, minHeight: 52 }} testID="save" />}>
      <Field big label="Name" value={p.name} onChangeText={(name) => setP({ ...p, name })} placeholder="Name it" maxLength={200} />
      <View style={{ gap: 12, marginTop: 6 }}>
        <View style={styles.row}>
          <Field label="Search for an address" value={q} onChangeText={setQ} onSubmitEditing={() => void search()} returnKeyType="search" placeholder="Address or business" style={styles.fill} />
          <Key label={busy === 'search' ? 'Looking…' : 'Search'} onPress={() => void search()} disabled={busy !== null || !q.trim()} />
        </View>
        {found?.map((f, i) => (
          <Pressable key={i} role="button" onPress={() => { void pinTo(f, f); setFound(null); setQ(''); setFit((n) => n + 1); }} style={[styles.hit, { borderBottomColor: t.color.line }]}>
            <T weight="strong" numberOfLines={1}>{f.name}</T>
            <T size="small" ink="quiet" numberOfLines={2}>{f.address}</T>
          </Pressable>
        ))}
        <Key label={busy === 'here' ? 'Finding you…' : 'Use where I am'} icon="here" onPress={() => void here()} disabled={busy !== null} />
        {trouble ? <T ink="late" role="alert">{trouble}</T> : null}
        <Map places={[p]} fit={`${fit}`} onPlace={(at) => void pinTo(at)} style={[styles.map, { borderRadius: t.radius.medium }]} />
        <T size="small" ink={p.unplaced ? 'late' : 'quiet'}>{p.unplaced ? 'Tap the map to put the pin in.' : p.address || `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`}</T>
        <Line label="Reaches" help={p.radius < 100 ? 'Under 100 m, phones often miss it.' : undefined}>
          <Stepper
            label="Reaches"
            value={sayDistance(p.radius, s, usesMiles)}
            atMin={p.radius <= RADIUS.min}
            atMax={p.radius >= RADIUS.max}
            onStep={(d) => setP({ ...p, radius: step(RADIUS, p.radius, d) })}
            live
            typed={sayDistance(p.radius, s, usesMiles)}
            onType={(x) => { const m = readDistance(x, s, usesMiles); if (m !== null) setP({ ...p, radius: Math.round(Math.min(RADIUS.max, Math.max(RADIUS.min, m))) }); }}
          />
        </Line>
        {!isNew && (
          <Key label={waiting ? `Delete, and leave ${waiting} without a place` : 'Delete this place'} icon="trash" tone="late" style={{ backgroundColor: t.color.key }} onPress={() => { drop('places', [p.id]); onClose(); }} />
        )}
      </View>
    </Sheet>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', gap: 8 },
  hit: { minHeight: 52, justifyContent: 'center', borderBottomWidth: 1, paddingVertical: 6 },
  map: { height: 280 },
});
