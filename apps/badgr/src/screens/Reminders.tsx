import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SEC, finished, remove, sections, type Reminder } from '@alarmed/core';
import { done } from '../state/do';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { act, open, toggleFold, useFolded, useUi } from '../state/ui';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import { Key } from '../ui/kit';
import { EDGE, Stripe, useColumns } from '../ui/Stripe';
import { T, useTheme } from '../ui/theme';
import { Header } from './Header';
import { Row, syncPick } from './Row';

type Item =
  | { k: 'head'; id: string; title: string; detail?: string; color?: string; late?: boolean; count: number; ids: string[]; shut: boolean }
  | { k: 'row'; id: string; r: Reminder; plainDay: boolean; leaving?: boolean };

export function Reminders() {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const now = useNow(s['list.exact'] ? SEC : undefined);
  const query = useUi((u) => u.query) ?? '';
  const showDone = useUi((u) => u.showDone);
  const picked = useUi((u) => u.picked);
  const folded = useFolded();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [ghosts, setGhosts] = useState<{ r: Reminder; after: string | null; key: string }[]>([]);
  useEffect(() => syncPick(picked), [picked]);

  const items = useMemo<Item[]>(() => {
    if (showDone) return finished(doc, query).map((r) => ({ k: 'row', id: r.id, r, plainDay: false }));
    return sections(doc, s, now, query).flatMap((x): Item[] => {
      const shut = folded.includes(x.id) && !query;
      return [
        { k: 'head', id: `h-${x.id}`, title: x.title, detail: x.detail, color: x.color, late: x.late, count: x.items.length, ids: x.items.map((r) => r.id), shut },
        ...(shut ? [] : x.items.map((r): Item => ({ k: 'row', id: r.id, r, plainDay: x.id === 'tomorrow' || x.id === 'today' }))),
      ];
    });
  }, [doc, s, now, query, showDone, folded]);

  // What was just finished stays a moment, ticked, so you can see which one it was.
  const shown = useMemo(() => {
    if (!ghosts.length) return items;
    const out = [...items];
    for (const g of ghosts) {
      const at = g.after === null ? 0 : out.findIndex((i) => i.id === g.after) + 1;
      out.splice(Math.max(0, at), 0, { k: 'row', id: g.key, r: g.r, plainDay: true, leaving: true });
    }
    return out;
  }, [items, ghosts]);

  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  });
  const linger = t.motion.ms(520);
  const onDone = useCallback((r: Reminder) => {
    const list = latest.current;
    const i = list.findIndex((x) => x.id === r.id);
    if (linger && i >= 0) {
      const g = { r, after: i > 0 ? list[i - 1].id : null, key: `gone-${r.id}-${Date.now()}` };
      setGhosts((x) => [...x, g]);
      setTimeout(() => setGhosts((x) => x.filter((y) => y !== g)), linger);
    }
    setExpanded((e) => (e === r.id ? null : e));
    done([r.id]);
  }, [linger]);

  return (
    <View style={styles.fill}>
      <Header tab="reminders" />
      <FlatList
        data={shown}
        keyExtractor={(i) => i.id}
        extraData={[now, expanded, picked, t]}
        initialNumToRender={16}
        windowSize={9}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        renderItem={({ item }) =>
          item.k === 'head' ? <Head item={item} /> : (
            <Row
              r={item.r}
              now={now}
              categories={doc.categories}
              expanded={expanded === item.r.id && !item.leaving}
              onExpand={setExpanded}
              picked={picked ? picked.includes(item.r.id) : null}
              onDone={onDone}
              leaving={item.leaving}
              plainDay={item.plainDay}
            />
          )
        }
        ListEmptyComponent={<Empty query={query} done={showDone} />}
        ListFooterComponent={shown.length ? <Tail done={showDone} ids={showDone ? items.map((i) => i.id) : []} /> : undefined}
      />
    </View>
  );
}

function Head({ item }: { item: Extract<Item, { k: 'head' }> }) {
  const t = useTheme();
  const cols = useColumns();
  return (
    <View style={[styles.head, { paddingLeft: EDGE }]}>
      <View style={{ width: cols.time }} />
      <Stripe color={item.late ? t.color.late : undefined} />
      <Pressable role="button" aria-expanded={!item.shut} aria-label={`${item.title}, ${item.count}`} onPress={() => toggleFold(item.id.slice(2))} style={styles.headText}>
        {item.color && <View style={[styles.dot, { backgroundColor: item.color }]} />}
        <T size="head" weight="heavy" ink={item.late ? 'late' : 'text'} role="heading" aria-level={2}>{item.title}</T>
        {item.detail && !item.shut ? <T size="small" ink="quiet">{item.detail}</T> : null}
        {item.shut && <T size="small" ink="quiet">{item.count} hidden</T>}
        {item.shut && <Icon name="chevron" size={16} color={t.color.quiet} />}
      </Pressable>
      {item.late && item.count > 1 && !item.shut && <Key label="All done" tone="plain" size="small" onPress={() => done(item.ids)} style={{ marginRight: 4, alignSelf: 'flex-end', minHeight: 36, paddingVertical: 4 }} />}
    </View>
  );
}

function Tail({ done: isDone, ids }: { done: boolean; ids: string[] }) {
  const cols = useColumns();
  return (
    <View>
      <View style={[styles.tail, { paddingLeft: EDGE + cols.time }]}><Stripe end="bottom" /></View>
      {isDone && ids.length > 0 && (
        <Key label="Throw all of these out" tone="ghost" icon="trash" style={styles.clear} onPress={() => act(`${ids.length} thrown out`, (d, n) => ids.reduce((x, id) => remove(x, 'reminders', id, n), d))} />
      )}
    </View>
  );
}

function Empty({ query, done: isDone }: { query: string; done: boolean }) {
  const t = useTheme();
  const cols = useColumns();
  const line = query ? `Nothing matches “${query}”.` : isDone ? 'Nothing finished yet.' : 'Nothing to bug you about.';
  const more = query ? 'Try fewer letters.' : isDone ? 'I’ll remember it when it happens.' : 'Enjoy it. I’ll be right here.';
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyStripe, { left: EDGE + cols.time }]}><Stripe end="bottom" /></View>
      <View style={{ marginLeft: cols.title + 8, gap: 4 }}>
        {t.face && !query && <View style={{ marginBottom: 10, marginLeft: -6 }}><Badger size={112} level={0} /></View>}
        <T size="title" weight="heavy">{line}</T>
        <T ink="quiet">{more}</T>
        {!query && !isDone && <Key label="Bring mine from another device" icon="arrive" tone="plain" size="small" onPress={() => open({ kind: 'move' })} style={{ alignSelf: 'flex-start', marginLeft: -12, marginTop: 8 }} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingBottom: 24, flexGrow: 1 },
  head: { flexDirection: 'row', alignItems: 'stretch', minHeight: 44 },
  headText: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingBottom: 5, paddingTop: 12, paddingLeft: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, marginBottom: 6 },
  tail: { height: 36, flexDirection: 'row' },
  clear: { marginHorizontal: 16, marginTop: 12 },
  empty: { paddingTop: 48, paddingRight: 20, minHeight: 300 },
  emptyStripe: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' },
});
