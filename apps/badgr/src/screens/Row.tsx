import { memo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type HostInstance } from 'react-native';
import { appRules, fireTime, ownColor, row as describe, sayShort, words, type Category, type Reminder, type SwipeAction } from '@alarmed/core';
import { copyReminder, drop, pauseReminder, shareItem, shift, snooze, snoozeTomorrow, undone } from '../state/do';
import { page, setUi } from '../state/ui';
import { useSettings } from '../state/store';
import { feel } from '../device/feel';
import { Icon } from '../ui/Icon';
import { Fold, Key, Mark, Strip, useHold } from '../ui/kit';
import { SnoozeGrid } from '../ui/Snooze';
import { Claws, EDGE, RAIL, Stripe, useColumns } from '../ui/Stripe';
import { SwipeRow, type RowButton } from '../ui/SwipeRow';
import { T, useTheme } from '../ui/theme';

export interface RowProps {
  r: Reminder;
  now: number;
  categories: readonly Category[];
  expanded: boolean;
  onExpand: (id: string | null) => void;
  /** null = not picking. */
  picked: boolean | null;
  onDone: (r: Reminder) => void;
  /** Just finished, on its way out. */
  leaving?: boolean;
  /** Under a heading that already says the day. */
  plainDay?: boolean;
  /** Places say IN or OUT where the time would be. */
  place?: { trigger: 'arrive' | 'leave'; fired: boolean };
}

export const openNotes = (id: string): void => page.open({ kind: 'notes', id, of: 'reminders' });

function Nudge({ label, say, onPress }: { label: string; say: string; onPress: () => void }) {
  const hold = useHold(onPress);
  return <Key label={label} say={say} {...hold} quietTap><T weight="digits" size="time">{label}</T></Key>;
}

function Drawer({ r }: { r: Reminder }) {
  const s = useSettings();
  const [snoozing, setSnoozing] = useState(false);
  const { nudges } = appRules(s);
  /** Nothing to be earlier than, or to pause. Later still makes sense: from now. */
  const undated = !r.place && fireTime(r) === null;
  const w = words(s);
  if (snoozing) {
    return (
      <View style={styles.drawer}>
        <SnoozeGrid r={r} onBack={() => setSnoozing(false)} onPick={(at, usual) => { setSnoozing(false); snooze([r.id], usual ? undefined : at); }} />
      </View>
    );
  }
  return (
    <View style={styles.drawer}>
      {!r.place && (
        <Strip cols={nudges.length + (undated ? 2 : 1)}>
          {(undated ? [1] : [-1, 1]).flatMap((dir) => [
            ...nudges.map((m, i) => (
              <Nudge key={`${dir}${m}${i}`} label={`${dir < 0 ? '−' : '+'}${sayShort(m)}`} say={`${dir < 0 ? '−' : '+'}${sayShort(m)}, ${dir < 0 ? 'earlier' : 'later'}`} onPress={() => shift([r.id], dir * m)} />
            )),
            ...(dir < 0 || undated ? [<Key key="edit" label="Edit" onPress={() => page.edit(r.id)} />] : []),
            ...(dir > 0 ? [<Key key="notes" label="Notes" onPress={() => openNotes(r.id)} />] : []),
          ])}
        </Strip>
      )}
      <Strip>
        {r.place && <Key label="Edit" icon="pencil" stacked onPress={() => page.edit(r.id)} />}
        {r.place && <Key label="Notes" icon="note" stacked onPress={() => openNotes(r.id)} />}
        <Key label={w.snooze === 'Snooze' ? 'Snooze' : 'Later'} icon="snooze" stacked onPress={() => setSnoozing(true)} />
        {(!undated || r.pausedAt) && <Key label={r.pausedAt ? 'Resume' : 'Pause'} icon={r.pausedAt ? 'play' : 'pause'} stacked onPress={() => pauseReminder([r.id])} />}
        <Key label="Copy" icon="copy" stacked onPress={() => copyReminder(r.id)} />
        <Key label="Share" icon="share" stacked onPress={() => void shareItem(r.id)} />
        <Key label="Delete" icon="trash" stacked onPress={() => drop('reminders', [r.id])} />
      </Strip>
    </View>
  );
}

export const Row = memo(function Row({ r, now, categories, expanded, onExpand, picked, onDone, leaving, plainDay, place }: RowProps) {
  const t = useTheme();
  const s = useSettings();
  const cols = useColumns();
  const x = describe(r, { categories: categories as Category[] }, s, now);
  const finished = r.completedAt !== null;
  const color = x.color ? ownColor(x.color, t) : null;
  const hot = x.late && !x.paused;
  const ink = leaving || finished || x.paused ? t.color.quiet : t.color.text;

  const act = (a: SwipeAction) => {
    switch (a) {
      case 'done': return onDone(r);
      case 'snooze': return snooze([r.id]);
      case 'tomorrow': return snoozeTomorrow(r.id);
      case 'edit': return page.edit(r.id);
      case 'notes': return openNotes(r.id);
      case 'pause': return pauseReminder([r.id]);
      case 'delete': return drop('reminders', [r.id]);
      default: return undefined;
    }
  };
  const buttons: RowButton[] = [
    { label: 'Snooze', icon: 'snooze', run: () => snooze([r.id]) },
    { label: 'Notes', icon: 'note', run: () => openNotes(r.id) },
    { label: 'Share', icon: 'share', run: () => void shareItem(r.id) },
    { label: 'Copy', icon: 'copy', run: () => copyReminder(r.id) },
    { label: 'Delete', icon: 'trash', bad: true, run: () => drop('reminders', [r.id]) },
  ];

  const top = useRef<HostInstance>(null);
  const press = () => {
    if (leaving) return undefined;
    if (picked !== null) return togglePick(r.id);
    if (finished) return page.edit(r.id);
    feel('tap');
    onExpand(expanded ? null : r.id);
  };
  const facts = [...(x.away && !finished ? [x.away] : []), ...x.facts];
  const day = plainDay && !finished ? '' : x.day;

  return (
    <>
      <SwipeRow act={act} buttons={buttons} disabled={picked !== null || leaving || finished}>
        <View ref={top} style={[styles.row, { minHeight: t.row.min, paddingLeft: EDGE }]}>
          <View style={[styles.time, { width: cols.time, paddingTop: t.row.pad }]}>
            {place ? (
              <T size="time" weight="digits" color={place.fired ? t.color.late : ink}>{place.trigger === 'arrive' ? 'IN' : 'OUT'}</T>
            ) : x.digits ? (
              <View style={styles.clock}>
                <T size="time" weight="digits" color={hot ? t.color.late : ink}>{x.digits}</T>
                {x.suffix ? <T size="small" weight="digits" color={hot ? t.color.late : t.color.quiet} style={styles.suffix}>{x.suffix}</T> : null}
              </View>
            ) : (
              <T size="time" weight="digits" ink="quiet">–</T>
            )}
            {day ? <T size="small" ink="quiet" numberOfLines={2} style={styles.right}>{day}</T> : null}
          </View>
          <Stripe color={hot ? t.color.late : undefined} />
          <Pressable
            role="button"
            aria-label={x.spoken}
            aria-expanded={picked === null && !finished ? expanded : undefined}
            onPress={press}
            onLongPress={() => {
              // Only what the picker can work with: open ones with a time, not places and not what's finished.
              if (picked !== null || finished || leaving || place) return;
              feel('tick');
              setUi({ picked: [r.id] });
            }}
            delayLongPress={380}
            style={[styles.main, { paddingVertical: t.row.pad }]}
          >
            <View style={styles.titleLine}>
              {color && <Mark color={color} style={styles.dot} />}
              {r.priority > 0 && !finished && <T size="head" weight="label" ink={r.priority === 3 ? 'late' : 'accent'} aria-label={['', 'Low priority', 'Medium priority', 'Urgent'][r.priority]}>{'!'.repeat(r.priority)}</T>}
              <T size="head" weight={t.boldTitles ? 'strong' : 'text'} color={ink} numberOfLines={expanded ? 6 : 2} style={[styles.title, (leaving || finished) && styles.struck]}>{r.title || 'Untitled'}</T>
            </View>
            {(facts.length > 0 || x.checklist) && (
              <T size="small" color={hot ? t.color.late : t.color.quiet} numberOfLines={expanded ? 4 : 1}>
                {[...facts, ...(x.checklist ? [`${x.checklist.done} of ${x.checklist.total} checked`] : [])].join(' · ')}
              </T>
            )}
            {x.notes ? <T size="small" ink="quiet" numberOfLines={1}>{x.notes}</T> : null}
          </Pressable>
          {!expanded && <View pointerEvents="none" style={[styles.rule, { left: EDGE + cols.time + RAIL + 4, backgroundColor: t.color.line }]} />}
          {x.claws > 0 && picked === null && !leaving && <View style={styles.claws}><Claws n={x.claws} /></View>}
          <Pressable
            role="checkbox"
            aria-label={picked !== null ? `Pick ${r.title}` : finished ? `Put ${r.title} back` : `Finish ${r.title}`}
            aria-checked={picked ?? (finished || !!leaving)}
            // On its way out: a second tap here would finish the next one as well.
            disabled={leaving}
            onPress={() => (picked !== null ? togglePick(r.id) : finished ? undone(r.id) : onDone(r))}
            style={styles.tick}
          >
            {({ pressed }) => {
              const on = picked ?? (finished || !!leaving);
              const c = picked !== null ? t.color.accent : t.color.good;
              return (
                <View style={[styles.circle, { borderColor: on ? c : hot ? t.color.late : t.color.quiet, backgroundColor: on ? c : pressed ? t.color.key : 'transparent', borderRadius: Math.min(14, t.radius.large) }]}>
                  {(on || pressed) && <Icon name="check" size={18} color={on ? t.color.ground : t.color.quiet} />}
                </View>
              );
            }}
          </Pressable>
        </View>
      </SwipeRow>
      {/* Outside, or a drag that just missed the hours in here would finish it. */}
      <Fold open={expanded && picked === null && !leaving && !finished} top={top}>
        <View style={[styles.under, { paddingLeft: EDGE + cols.time }]}>
          <Stripe color={hot ? t.color.late : undefined} />
          <Drawer r={r} />
        </View>
      </Fold>
    </>
  );
});

export function togglePick(id: string): void {
  setPick((have) => (have.includes(id) ? have.filter((x) => x !== id) : [...have, id]));
}
let current: readonly string[] = [];
export function setPick(f: (have: readonly string[]) => readonly string[]): void {
  current = f(current);
  setUi({ picked: current.length ? current : null });
}
export const syncPick = (p: readonly string[] | null): void => {
  current = p ?? [];
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  time: { alignItems: 'flex-end' },
  clock: { flexDirection: 'row', alignItems: 'flex-start', gap: 2 },
  suffix: { marginTop: 1 },
  right: { textAlign: 'right' },
  main: { flex: 1, justifyContent: 'center', gap: 2, paddingLeft: 4 },
  titleLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  title: { flexShrink: 1 },
  struck: { textDecorationLine: 'line-through' },
  dot: { marginTop: 6 },
  rule: { position: 'absolute', right: 0, bottom: 0, height: 1 },
  claws: { justifyContent: 'center', paddingLeft: 6 },
  tick: { width: 52, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 26, height: 26, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  under: { flexDirection: 'row' },
  drawer: { flex: 1, paddingRight: 12, paddingBottom: 14, paddingTop: 2, paddingLeft: 4, gap: 8 },
});
