import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, type HostInstance } from 'react-native';
import { SEC, finished, remove, sections, type Mark as OnTape, type Reminder } from '@alarmed/core';
import { done } from '../state/do';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { act, goTab, page, toggleFold, useFolded, useUi } from '../state/ui';
import { Badger } from '../ui/Badger';
import { Icon } from '../ui/Icon';
import { Key, Mark, Strip } from '../ui/kit';
import { ShowCtx, useShow } from '../ui/show';
import { EDGE, RAIL, Stripe, useColumns } from '../ui/Stripe';
import { useToastRoom } from '../ui/Toast';
import { T, useTheme } from '../ui/theme';
import { Header } from './Header';
import { Row, syncPick } from './Row';

type Item =
  | { k: 'head'; id: string; title: string; detail?: string; color?: string; late?: boolean; count: number; ids: string[]; shut: boolean }
  | { k: 'row'; id: string; r: Reminder; plainDay: boolean; leaving?: boolean };

export function Reminders() {
  const room = useToastRoom();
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

  const { frame, show: bring, watch } = useShow(useCallback((offset, animated) => list.current?.scrollToOffset({ offset, animated }), []));
  /** Touched on the tape: open it, wherever it is on the page. */
  const list = useRef<FlatList<Item>>(null);
  const show = useCallback((m: OnTape) => {
    if (m.type === 'timer') return goTab('timers');
    const index = latest.current.findIndex((x) => x.id === m.id);
    // A place waits on its own page, and a folded heading keeps what's in it to itself.
    if (index < 0) return undefined;
    setExpanded(m.id);
    return list.current?.scrollToIndex({ index, viewPosition: 0.2, animated: !t.motion.still });
  }, [t.motion.still]);

  return (
    <View style={styles.fill}>
      <Header tab="reminders" onMark={show} />
      <View ref={frame} style={styles.fill}><ShowCtx value={bring}><FlatList
        ref={list}
        {...watch}
        // Not measured yet, that far down: go about there, and by then it is.
        onScrollToIndexFailed={(e) => {
          list.current?.scrollToOffset({ offset: e.averageItemLength * e.index, animated: false });
          setTimeout(() => list.current?.scrollToIndex({ index: e.index, viewPosition: 0.2, animated: false }), 60);
        }}
        data={shown}
        keyExtractor={(i) => i.id}
        extraData={[now, expanded, picked, t]}
        initialNumToRender={16}
        windowSize={9}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.list, { paddingBottom: 24 + room }]}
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
      /></ShowCtx></View>
    </View>
  );
}

function Head({ item }: { item: Extract<Item, { k: 'head' }> }) {
  const t = useTheme();
  const cols = useColumns();
  const show = useContext(ShowCtx);
  const top = useRef<HostInstance>(null);
  const press = () => {
    toggleFold(item.id.slice(2));
    // What comes back is on the page a moment later. The first few of them will do.
    if (item.shut) setTimeout(() => top.current && show?.(top.current, top.current, Math.min(3, item.count) * t.row.min), 80);
  };
  return (
    <View ref={top} style={[styles.head, { paddingLeft: EDGE }]}>
      <View style={{ width: cols.time }} />
      <Stripe color={item.late ? t.color.late : undefined} />
      <Pressable role="button" aria-expanded={!item.shut} aria-label={`${item.title}, ${item.count}`} onPress={press} style={styles.headText}>
        {item.color && <Mark color={item.color} style={styles.dot} />}
        <T size="head" weight="label" ink={item.late ? 'late' : 'text'} role="heading" aria-level={2} style={{ fontSize: t.type.head * t.labelScale * 1.12 }}>{item.title}</T>
        {item.shut && <T ink="quiet" weight="label">{item.count} hidden</T>}
        {item.shut && <Icon name="chevron" size={16} color={t.color.quiet} />}
        <View style={styles.fill} />
        {item.detail && !item.shut ? <T ink="quiet" weight="label" style={styles.detail}>{item.detail}</T> : null}
      </Pressable>
      {item.late && item.count > 1 && !item.shut && <Key label="All done" tone="plain" onPress={() => done(item.ids)} style={styles.all} />}
      <View pointerEvents="none" style={[styles.rule, { left: EDGE + cols.time + RAIL + 4, backgroundColor: item.late ? t.color.late : t.color.stripe }]} />
    </View>
  );
}

function Tail({ done: isDone, ids }: { done: boolean; ids: string[] }) {
  const cols = useColumns();
  return (
    <View>
      <View style={[styles.tail, { paddingLeft: EDGE + cols.time }]}><Stripe end="bottom" /></View>
      {isDone && ids.length > 0 && (
        <Key label="Throw all of these out" icon="trash" style={styles.clear} onPress={() => act(`${ids.length} thrown out`, (d, n) => ids.reduce((x, id) => remove(x, 'reminders', id, n), d))} />
      )}
    </View>
  );
}

/** Between them they show off a day, a time, a repeat and badgrs. */
const TRY = ['Trash every Tuesday 7pm', 'Pills every day 8am badgr 5m', 'Call mom tomorrow noon'];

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
        <T size="title" weight="label">{line}</T>
        <T ink="quiet">{more}</T>
        {!query && !isDone && (
          <View style={{ marginTop: 18, gap: 8 }}>
            <T weight="label" ink="quiet">Say it any way you like:</T>
            <Strip cols={1}>
              {TRY.map((x) => <Key key={x} label={x} say={`Start with: ${x}`} onPress={() => page.addReminder({ title: x })} style={styles.example}><T weight="label" style={styles.fill}>{x}</T><Icon name="plus" size={18} color={t.color.accent} /></Key>)}
            </Strip>
          </View>
        )}
        {!query && !isDone && <Key label="Bring mine from another device" icon="arrive" tone="plain" size="small" onPress={() => page.open({ kind: 'move' })} style={{ alignSelf: 'flex-start', marginLeft: -12, marginTop: 8 }} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { flexGrow: 1 },
  head: { flexDirection: 'row', alignItems: 'stretch', minHeight: 50 },
  rule: { position: 'absolute', right: 0, bottom: 0, height: 3 },
  detail: { paddingRight: 16 },
  all: { alignSelf: 'flex-end', alignItems: 'flex-end', minHeight: 44, paddingTop: 4, paddingBottom: 8 },
  headText: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingBottom: 6, paddingTop: 16, paddingLeft: 4 },
  dot: { marginBottom: 6 },
  tail: { height: 36, flexDirection: 'row' },
  example: { justifyContent: 'flex-start', paddingHorizontal: 12, minHeight: 48 },
  clear: { marginHorizontal: 16, marginTop: 12 },
  empty: { paddingTop: 48, paddingRight: 20, minHeight: 300 },
  emptyStripe: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' },
});
