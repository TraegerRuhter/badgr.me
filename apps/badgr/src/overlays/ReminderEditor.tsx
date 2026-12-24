/** New and edit are the same screen. Everything a reminder can do, with what it will do said in one line. */
import { useCallback, useContext, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  DAY_NAMES, HOUR, MIN, NO_REPEAT, REGISTRY, addDays, addItems, appRules, blankReminder, fireTime, iso, isLive, joinRounds, melodyName, ms, nagPlan, notesMode, ownColor, parseEntry, parts, preview, put, rebase, roundPreview, sayDate, sayDuration,
  sayHeadsUp, sayNag, sayRepeat, sayRounds, sayShort, sayThen, sayWhen, setDue, shortDay, startNotes, startOfDay, tidyTitle, togglePause, words, type Doc, type Escalate, type HeadsUp, type Nag, type Reminder, type Repeat, type Rounds,
} from '@alarmed/core';
import { askWhere } from '../device/position';
import { copyReminder, done, drop, undone } from '../state/do';
import { useNow } from '../state/clock';
import { askMay } from '../state/may';
import { commit, use, useSettings } from '../state/store';
import { act, addPlace, open, say, setUi } from '../state/ui';
import { Chips, Field, Fold, IconKey, Key, Segments, Strip, Switch } from '../ui/kit';
import { Count, Line, MelodyPicker, Minutes, NotesBox, Rule } from '../ui/parts';
import { Sheet, Tight } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';
import { following } from '../ui/Tape';
import { MonthGrid, WhenPicker } from '../ui/When';

type Part = 'nag' | 'repeat' | 'rounds' | 'headsUp' | 'snooze' | 'sound' | 'category' | 'priority' | 'notes' | 'until' | 'end';
/** What was set by hand. The words you type never overrule your fingers. */
type Hand = 'when' | 'repeat' | 'rounds' | 'nag' | 'headsUp' | 'category' | 'priority' | 'place';

export const PRIORITY = ['None', 'Low', 'Medium', 'Urgent'] as const;
const ESCALATE: { value: Escalate; label: string }[] = [
  { value: 'none', label: 'Same pace' }, { value: 'tighten', label: 'Closer' }, { value: 'louder', label: 'Louder' }, { value: 'both', label: 'Both' },
];

const NAGS = [1, 5, 15, 30, 60] as const;
/** The point of the whole thing, so it sits right under the time: how often it bugs you until you do it. One tap. */
function NagRow({ every, label, again, says, onPick }: { /** Null when it won't. */ every: number | null; label: string; again: string; says: string; onPick: (every: number | null) => void }) {
  const t = useTheme();
  // Your own number has its place among the usual ones.
  const list = every === null || (NAGS as readonly number[]).includes(every) ? NAGS : [...NAGS, every].sort((a, b) => a - b);
  const key = (value: number | null, text: string, spoken: string) => {
    const on = value === every;
    return (
      <Key key={text} label={text} say={spoken} role="radio" on={on} onPress={() => onPick(value)} style={[styles.nagKey, on && value !== null && { backgroundColor: t.color.fill }]}>
        <T weight="digits" size="time" numberOfLines={1} color={on ? (value === null ? t.color.ground : t.color.onFill) : undefined}>{text}</T>
      </Key>
    );
  };
  return (
    <View style={{ gap: 7 }} testID="nag-row">
      <View style={styles.nagTop}>
        <T weight="label" size="head">{label}</T>
        <T ink="quiet" numberOfLines={1} style={styles.nagSays}>{says}</T>
      </View>
      <Strip role="radiogroup" label={`${again} every`} cols={t.type.time > 28 ? 4 : undefined}>
        {key(null, 'Off', 'Off, ring once')}
        {list.map((m) => key(m, sayShort(m), `${sayShort(m)}, ${again} every ${sayDuration(m)}`))}
      </Strip>
    </View>
  );
}

/** Steps aside while the keyboard is up. */
function Aside({ when = true, children }: { when?: boolean; children: React.ReactNode }) {
  return useContext(Tight) && when ? null : <>{children}</>;
}

const upper = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);

/** Said in full when there's room for it, a cross at the end of the row when there isn't. */
function JustWords({ onPress }: { onPress: () => void }) {
  const say = "Just the words. Don’t read anything into them";
  return useContext(Tight)
    ? <IconKey icon="close" size={16} label={say} onPress={onPress} />
    : <Key label="Just the words" say={say} size="small" tone="plain" onPress={onPress} style={styles.literal} />;
}

export function ReminderEditor({ draft: from, base = from, isNew, start, onClose, under }: { draft: Reminder; base?: Reminder; isNew: boolean; start?: 'notes' | 'place'; onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const now = useNow();
  const w = words(s);
  const [own, setOwn] = useState<Reminder>(() => {
    const first = doc.places.find(isLive);
    return start === 'place' && !from.place && first ? { ...from, place: { placeId: first.id, trigger: 'arrive', again: false, firedAt: null } } : from;
  });
  const [text, setText] = useState(from.title);
  const [literal, setLiteral] = useState(!isNew);
  const [hands, setHands] = useState<ReadonlySet<Hand>>(new Set());
  const [part, setPart] = useState<Part | null>(start === 'notes' ? 'notes' : null);
  const [more, setMore] = useState(!isNew || !appRules(s).tuckOptions);
  const [kind, setKind] = useState<'time' | 'place' | 'none'>(from.place || start === 'place' ? 'place' : from.dueAt ? 'time' : 'none');
  const [mode, setMode] = useState(notesMode(from.notes, s));
  /** Typed in the box for the next item, but not added yet. */
  const [loose, setLoose] = useState('');
  /** "In 10 min" is from when you said it, not from when this was opened: on a desk it can stand open all day. */
  const [typed, setTyped] = useState(now);

  const read = useMemo(() => (literal ? null : parseEntry(text, typed, s, doc)), [literal, text, typed, s, doc]);
  const r = useMemo<Reminder>(() => {
    let x = own;
    if (!read) return x;
    const free = (h: Hand) => !hands.has(h);
    if (read.place && free('place') && free('when')) x = { ...setDue(x, null), place: { again: false, firedAt: null, ...read.place } };
    else if (read.at !== null && free('when') && !x.place) x = setDue(x, read.at);
    if (read.repeat && free('repeat')) x = { ...x, repeat: read.repeat };
    if (read.rounds && free('rounds') && !x.place) {
      x = { ...x, rounds: { ...x.rounds, ...read.rounds } };
      if (read.began !== null && read.at !== null && free('when')) x = joinRounds(x, read.began, read.at);
    }
    if (read.nag && free('nag')) x = { ...x, nag: read.nag };
    if (read.headsUp && free('headsUp')) x = { ...x, headsUp: { ...x.headsUp, on: true, ...read.headsUp } };
    if (read.categoryId && free('category')) x = { ...x, categoryId: read.categoryId };
    if (read.priority && free('priority')) x = { ...x, priority: read.priority };
    return x;
  }, [own, read, hands]);
  const shownKind = r.place ? 'place' : read?.at != null && !hands.has('when') ? 'time' : kind;
  /** With no date there's nothing to ring, repeat or silence, unless it was snoozed from the list: then it has a time after all. */
  const rings = shownKind !== 'none' || r.snoozedUntil !== null;

  const set = (patch: Partial<Reminder>, hand?: Hand) => {
    setOwn({ ...r, ...patch });
    if (hand) setHands(new Set([...hands, hand]));
  };
  const nag = (p: Partial<Nag>) => set({ nag: { ...r.nag, ...p } }, 'nag');
  /** From the row under the time. How many times, and how it grows, stay as they are here or in Settings. */
  const plan = nagPlan(r.nag, s);
  const nagEvery = (every: number | null) => nag({
    ...(r.nag.mode === 'default' ? { times: s['nag.times'] || null, escalate: s['nag.escalate'] } : {}),
    ...(every === null ? { mode: 'off' } : { mode: 'on', everyMin: every }),
  });
  const follow = useCallback((at: number) => following(setDue(r, at), s, at), [r, s]);
  const nagRow = <NagRow label={w.nag} again={w.again} every={plan ? plan.everyMs / MIN : null} says={plan ? sayNag(plan) : 'Rings once'} onPick={nagEvery} />;
  const rep = (p: Partial<Repeat>) => set({ repeat: { ...r.repeat, ...p } }, 'repeat');
  const rounds = (p: Partial<Rounds>) => set({ rounds: { ...r.rounds, ...p }, roundBase: null, roundIndex: 0 }, 'rounds');
  const heads = (p: Partial<HeadsUp>) => set({ headsUp: { ...r.headsUp, ...p } }, 'headsUp');
  const toggle = (p: Part) => () => setPart(part === p ? null : p);

  const due = ms(r.dueAt);
  /** None chosen means the day it falls on. */
  const weekdays = r.repeat.days.length ? r.repeat.days : [parts(due ?? now).dow];
  const places = doc.places.filter(isLive);
  const cats = doc.categories.filter((c) => isLive(c) && c.scope === 'reminder');
  const cat = cats.find((c) => c.id === r.categoryId);
  const title = tidyTitle(read ? read.title : text, s);
  const canSave = title.length > 0;

  const setKindTo = (k: 'time' | 'place' | 'none') => {
    setKind(k);
    if (k === 'none') setOwn({ ...setDue(r, null), place: null });
    if (k === 'time') setOwn({ ...setDue(r, due ?? fireTime(blankReminder(now, s)) ?? Math.ceil((now + HOUR) / HOUR) * HOUR), place: null });
    if (k === 'place') setOwn({ ...setDue(r, null), place: places[0] ? { placeId: places[0].id, trigger: 'arrive', again: false, firedAt: null } : null });
    setHands(new Set([...hands, 'when', 'place']));
  };

  const all = loose.trim() ? addItems(r.notes, loose) : r.notes;
  const final: Reminder = { ...r, title, notes: mode === 'checklist' && all.trim() ? startNotes(all, { ...s, 'add.checklist': 'checklist' }) : all };
  const changed = JSON.stringify(r) !== JSON.stringify(base) || text !== base.title || loose.trim() !== '';
  const half = changed && (!isNew || text.trim() !== '');
  const lost = shownKind === 'place' && !r.place;
  /** Only what was changed here, on top of whatever happened to it meanwhile. */
  const keep = (d: Doc, n: number) => put(d, 'reminders', rebase(base, final, d.reminders.find((x) => x.id === final.id)), n);
  const save = () => {
    if (!canSave || lost) return;
    const at = fireTime(final);
    act(isNew ? (at !== null && at > now ? `${title}: ${sayWhen(at, now, s)}` : `“${title}” added`) : `“${title}” saved`, keep);
    // Added while looking at what's done, or at a search: back to where it now is.
    if (isNew) setUi({ showDone: false, query: null });
    onClose();
    // Asked now, when it's plain why, and never before there's something to ring about.
    void askMay();
    if (final.place) void askWhere();
  };
  const leave = () => {
    onClose();
    if (!half) return;
    say(isNew ? 'Thrown away.' : 'Changes thrown away.', { action: { label: 'Bring it back', run: () => open({ kind: 'reminder', isNew, base, draft: { ...final, title: text } }) } });
  };
  /** Pressed with something changed: it's plain you meant that too. */
  const saveFirst = () => {
    if (changed && canSave && !lost) commit(null, keep);
  };

  const look = preview(r, s, now);
  return (
    <Sheet
      title={isNew ? 'New reminder' : 'Edit reminder'}
      onClose={leave}
      under={under}
      half={half}
      footer={(small) => (
        <Key label={isNew ? 'Add it' : 'Save'} tone="accent" disabled={!canSave || lost} onPress={save} style={small ? undefined : styles.save} testID="save">
          <T weight="label" size={small ? 'body' : 'title'} color={t.color.onFill} style={!small && { fontSize: Math.min(t.type.title * t.labelScale, 38) }}>{isNew ? 'Add it' : 'Save'}</T>
          {!small && <T weight="label" size="head" color={t.color.onFill} numberOfLines={1} style={{ flexShrink: 1 }}>{shownKind === 'time' && due !== null ? upper(sayThen(due, now, s)) : shownKind === 'place' ? doc.places.find((p) => p.id === r.place?.placeId)?.name ?? '' : ''}</T>}
        </Key>
      )}
    >
      <Field
        big
        label="Title"
        autoFocus={isNew}
        value={text}
        onChangeText={(x) => { setText(x); setTyped(Date.now()); }}
        onSubmitEditing={save}
        returnKeyType="done"
        placeholder="Badgr me about…"
        maxLength={2000}
        autoCapitalize={s['add.caps'] ? 'sentences' : 'none'}
      />
      {read && read.understood.length > 0 && (
        <View style={styles.got}>
          <T size="small" ink="quiet">Got it:</T>
          {read.understood.map((u, i) => (
            <View key={i} style={[styles.tag, { borderColor: t.color.accent }]}><T weight="label">{u.text}</T></View>
          ))}
          <JustWords onPress={() => setLiteral(true)} />
        </View>
      )}

      <View style={styles.block}>
        <Aside when={shownKind === 'time'}>
          <Segments
            label="When it should ring"
            value={shownKind}
            onChange={setKindTo}
            options={[{ value: 'time', label: 'At a time', icon: 'clock' }, { value: 'place', label: 'At a place', icon: 'pin' }, { value: 'none', label: 'No date' }]}
          />
        </Aside>
        {shownKind === 'time' && <WhenPicker at={due} id={r.id} follow={follow} onChange={(at) => { setOwn(setDue(r, at)); setKind('time'); setHands(new Set([...hands, 'when'])); }}>{nagRow}</WhenPicker>}
        {shownKind === 'place' && (
          <View style={{ gap: 10 }}>
            {places.length > 0 && (
              <Chips
                label="Place"
                value={r.place?.placeId ?? null}
                options={places.map((p) => ({ value: p.id, label: p.name || 'Unnamed', icon: p.unplaced ? ('warning' as const) : ('pin' as const) }))}
                onChange={(placeId) => set({ place: { trigger: 'arrive', again: false, ...r.place, placeId, firedAt: null } }, 'place')}
              />
            )}
            <Key label={places.length ? 'Another place' : 'Add a place'} icon="plus" onPress={() => addPlace((id) => setOwn((x) => ({ ...x, dueAt: null, place: { trigger: 'arrive', again: false, firedAt: null, ...x.place, placeId: id } })))} />
            {r.place && (
              <>
                <Segments label="Ring when I" value={r.place.trigger} onChange={(trigger) => r.place && set({ place: { ...r.place, trigger, firedAt: null } }, 'place')} options={[{ value: 'arrive', label: 'Get there', icon: 'arrive' }, { value: 'leave', label: 'Leave', icon: 'leave' }]} />
                <Line label="Every time, not just once"><Switch label="Every time, not just once" value={r.place.again} onChange={(again) => r.place && set({ place: { ...r.place, again } }, 'place')} /></Line>
              </>
            )}
            {r.place && nagRow}
          </View>
        )}
        <T ink={look.sentence.includes("won’t") ? 'late' : 'quiet'} aria-live="polite" testID="preview">{look.sentence}{look.times.length ? '.' : ''}</T>
      </View>

      {!more && <Aside><Key label="More" icon="chevron" onPress={() => setMore(true)} style={{ marginTop: 14 }} testID="more" /></Aside>}
      <Fold open={more}>
        <View style={[styles.rules, { borderTopColor: t.color.line }]}>
          {r.dueAt && (
            <Rule label="Repeat" value={sayRepeat(r.repeat, r.anchorAt, s, now) ?? 'Never'} open={part === 'repeat'} onToggle={toggle('repeat')}>
              <Chips
                label="Repeat"
                value={r.repeat.unit}
                onChange={(unit) => rep(unit === 'none' ? { ...NO_REPEAT, days: [] } : { unit, every: 1, days: unit === 'week' && due !== null ? [parts(due).dow] : [] })}
                options={[{ value: 'none', label: 'Never' }, { value: 'hour', label: 'Hourly' }, { value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }, { value: 'year', label: 'Yearly' }]}
              />
              {r.repeat.unit !== 'none' && (
                <>
                  <Line label="Every"><Count label="Every" value={r.repeat.every} max={999} onChange={(every) => rep({ every })} say={(n) => `${n} ${r.repeat.unit}${n === 1 ? '' : 's'}`} /></Line>
                  {r.repeat.unit === 'week' && (
                    <Strip label="On these days">
                      {Array.from({ length: 7 }, (_, i) => (Number(s['time.weekStart']) + i) % 7).map((d) => (
                        <Key key={d} label={DAY_NAMES[d]} role="checkbox" on={weekdays.includes(d)} onPress={() => {
                          const days = weekdays.includes(d) ? weekdays.filter((x) => x !== d) : [...weekdays, d].sort();
                          if (days.length) rep({ days });
                        }}><T weight="label" color={weekdays.includes(d) ? t.color.ground : undefined}>{shortDay(d).slice(0, 2)}</T></Key>
                      ))}
                    </Strip>
                  )}
                  {r.repeat.unit === 'month' && due !== null && (
                    <Segments label="On" value={r.repeat.monthBy} onChange={(monthBy) => rep({ monthBy })} options={[{ value: 'date', label: `Day ${parts(due).d}` }, { value: 'weekday', label: `${['1st', '2nd', '3rd', '4th', '5th'][Math.ceil(parts(due).d / 7) - 1]} ${shortDay(parts(due).dow)}` }, { value: 'last', label: 'Last day' }]} />
                  )}
                  <Line label="Count from" stack><Segments label="Count from" value={r.repeat.from} onChange={(x) => rep({ from: x })} options={[{ value: 'schedule', label: 'The calendar' }, { value: 'done', label: 'When I finish it' }]} /></Line>
                  <Line label="Stop" stack>
                    <Segments label="Stop" value={r.repeat.end} onChange={(end) => rep({ end, left: end === 'count' ? r.repeat.endCount : null, endDate: end === 'date' ? (r.repeat.endDate ?? iso(startOfDay(addDays(due ?? now, 30)))) : r.repeat.endDate })} options={[{ value: 'never', label: 'Never' }, { value: 'count', label: 'After' }, { value: 'date', label: 'On a day' }, { value: 'now', label: 'This one' }]} />
                  </Line>
                  {r.repeat.end === 'count' && <Line label="Times left"><Count label="Times left" value={r.repeat.left ?? r.repeat.endCount} max={9999} onChange={(n) => rep({ endCount: n, left: n })} /></Line>}
                  {r.repeat.end === 'date' && (
                    <>
                      <Line label="Last day"><Key label={sayDate(ms(r.repeat.endDate) ?? now, now, s)} size="small" onPress={() => setPart(part === 'end' ? 'repeat' : 'end')} /></Line>
                      <MonthGrid value={ms(r.repeat.endDate)} min={due ?? now} onPick={(d) => rep({ endDate: iso(startOfDay(d)) })} />
                    </>
                  )}
                  <Line label={w.auto} help="Rings, then ticks itself off."><Switch label={w.auto} value={r.repeat.auto} onChange={(auto) => rep({ auto })} /></Line>
                </>
              )}
            </Rule>
          )}

          {rings && (
            <Rule label={w.nag} value={r.nag.mode === 'default' ? `Same as Settings: ${sayNag(plan).toLowerCase()}` : r.nag.mode === 'off' ? 'Off. Rings once' : sayNag(plan)} open={part === 'nag'} onToggle={toggle('nag')}>
              <Segments label={w.nag} value={r.nag.mode} onChange={(m) => nag(m === 'on' && r.nag.mode === 'default' ? { mode: m, everyMin: s['nag.every'], times: s['nag.times'] || null, escalate: s['nag.escalate'] } : { mode: m })} options={[{ value: 'default', label: 'As in Settings' }, { value: 'on', label: 'My way' }, { value: 'off', label: 'Off' }]} />
              {r.nag.mode === 'on' && (
                <>
                  <Line label="Every"><Minutes label={`${w.again} every`} value={r.nag.everyMin} stops={REGISTRY['nag.every'].stops} max={43_200} onChange={(everyMin) => nag({ everyMin })} /></Line>
                  <Line label="Until it’s done"><Switch label="Until it’s done" value={r.nag.times === null} onChange={(x) => nag({ times: x ? null : 6 })} /></Line>
                  {r.nag.times !== null && <Line label="How many times"><Count label="How many times" value={r.nag.times} max={1000} onChange={(times) => nag({ times })} /></Line>}
                  <Line label="As I ignore it" stack><Segments label="As I ignore it" value={r.nag.escalate} onChange={(escalate) => nag({ escalate })} options={ESCALATE} /></Line>
                  <Line label="Give up by a certain day"><Switch label="Give up by a certain day" value={r.nag.until !== null} onChange={(x) => nag({ until: x ? iso(addDays(due ?? now, 1)) : null })} /></Line>
                  {r.nag.until !== null && <WhenPicker at={ms(r.nag.until)} onChange={(at) => nag({ until: iso(at) })} />}
                </>
              )}
            </Rule>
          )}

          {r.dueAt && (
            <Rule label={w.rounds} value={sayRounds(r.rounds)} open={part === 'rounds'} onToggle={toggle('rounds')}>
              <Line label="Several times a day" help="Like pills, water, or stretching."><Switch label={w.rounds} value={r.rounds.on} onChange={(on) => rounds({ on })} /></Line>
              {r.rounds.on && (
                <>
                  <Line label="Every"><Minutes label={`${w.rounds} every`} value={r.rounds.everyMin} stops={[5, 10, 15, 20, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, 720]} max={1440} onChange={(everyMin) => rounds({ everyMin })} /></Line>
                  <Line label="For" stack><Segments label="For" value={r.rounds.end} onChange={(end) => rounds({ end })} options={[{ value: 'day', label: 'All day' }, { value: 'count', label: 'So many' }, { value: 'duration', label: 'So long' }]} /></Line>
                  {r.rounds.end === 'count' && <Line label="Rounds"><Count label="Rounds" value={r.rounds.count} max={500} onChange={(count) => rounds({ count })} /></Line>}
                  {r.rounds.end === 'duration' && <Line label="Lasting"><Minutes label="Lasting" value={r.rounds.durationMin} stops={[30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 960, 1440]} max={43_200} onChange={(durationMin) => rounds({ durationMin })} /></Line>}
                  <Line label="Next one" stack><Segments label="Next one" value={r.rounds.mode} onChange={(m) => rounds({ mode: m })} options={[{ value: 'clock', label: 'On the clock' }, { value: 'after', label: 'After I finish' }]} /></Line>
                  {r.rounds.mode === 'clock' && <Line label={w.auto} help="Each round rings, then ticks itself off."><Switch label={`Rounds: ${w.auto}`} value={r.rounds.auto} onChange={(auto) => rounds({ auto })} /></Line>}
                  {r.rounds.mode === 'clock' && <T size="small" ink="quiet">{roundPreview(r, s, now).join(', ')}</T>}
                </>
              )}
            </Rule>
          )}

          {r.dueAt && (
            <Rule label={w.headsUp} value={sayHeadsUp(r.headsUp)} open={part === 'headsUp'} onToggle={toggle('headsUp')}>
              <Line label="Warn me beforehand"><Switch label={w.headsUp} value={r.headsUp.on} onChange={(on) => heads({ on })} /></Line>
              {r.headsUp.on && (
                <>
                  <Line label="How long before"><Count label="How long before" value={r.headsUp.amount} onChange={(amount) => heads({ amount })} /></Line>
                  <Segments label="Unit" value={r.headsUp.unit} onChange={(unit) => heads({ unit })} options={[{ value: 'minutes', label: 'Minutes' }, { value: 'hours', label: 'Hours' }, { value: 'days', label: 'Days' }, { value: 'weeks', label: 'Weeks' }]} />
                  <Line label="Show an alert"><Switch label={`${w.headsUp}: show an alert`} value={r.headsUp.show} onChange={(show) => heads({ show })} /></Line>
                  <Line label="Play a sound"><Switch label={`${w.headsUp}: play a sound`} value={r.headsUp.sound} onChange={(sound) => heads({ sound })} /></Line>
                  {r.headsUp.sound && <MelodyPicker label={`${w.headsUp} sound`} value={r.headsUp.melody} onChange={(m) => m && heads({ melody: m })} />}
                </>
              )}
            </Rule>
          )}

          {rings && (
            <Rule label={w.snooze} value={r.snoozeMin === null ? `Same as Settings: ${sayDuration(s['snooze.minutes'])}` : sayDuration(r.snoozeMin)} open={part === 'snooze'} onToggle={toggle('snooze')}>
              <Line label="Same as Settings"><Switch label={`${w.snooze}: same as Settings`} value={r.snoozeMin === null} onChange={(x) => set({ snoozeMin: x ? null : s['snooze.minutes'] })} /></Line>
              {r.snoozeMin !== null && <Line label="Snooze for"><Minutes label="Snooze for" value={r.snoozeMin} stops={REGISTRY['snooze.minutes'].stops} max={43_200} onChange={(snoozeMin) => set({ snoozeMin })} /></Line>}
            </Rule>
          )}

          {rings && (
            <Rule label={w.sound} value={!r.show ? 'No alert at all' : !r.sound ? 'Alert without sound' : r.melody === null ? `Same as Settings: ${melodyName(s['sound.melody'])}` : melodyName(r.melody)} open={part === 'sound'} onToggle={toggle('sound')}>
              <Line label="Show an alert"><Switch label="Show an alert" value={r.show} onChange={(show) => set({ show })} /></Line>
              {r.show && <Line label="Play a sound"><Switch label="Play a sound" value={r.sound} onChange={(sound) => set({ sound })} /></Line>}
              {r.show && r.sound && <MelodyPicker label={w.sound} value={r.melody} fallback={s['sound.melody']} onChange={(melody) => set({ melody })} />}
            </Rule>
          )}

          <Rule label="Category" value={cat?.name ?? 'None'} open={part === 'category'} onToggle={toggle('category')}>
            <Chips label="Category" value={r.categoryId ?? ''} onChange={(id) => set({ categoryId: id || null }, 'category')} options={[{ value: '', label: 'None' }, ...cats.map((c) => ({ value: c.id, label: c.name, color: ownColor(c.color, t) }))]} />
            <Key label="Edit categories" icon="pencil" tone="plain" size="small" onPress={() => open({ kind: 'categories' })} style={{ alignSelf: 'flex-start', marginLeft: -12 }} />
          </Rule>

          <Rule label="Priority" value={PRIORITY[r.priority]} open={part === 'priority'} onToggle={toggle('priority')}>
            <Segments label="Priority" value={r.priority} onChange={(p) => set({ priority: p as Reminder['priority'] }, 'priority')} options={PRIORITY.map((label, i) => ({ value: i, label }))} />
          </Rule>

          <Rule label="Notes" value={r.notes.trim() ? r.notes.replace(/- \[[ x]\] /g, '').split('\n').filter(Boolean).join(', ') : 'None'} open={part === 'notes'} onToggle={toggle('notes')} testID="notes-rule">
            <NotesBox value={r.notes} onChange={(notes) => set({ notes })} mode={mode} onMode={setMode} onLoose={setLoose} />
          </Rule>

          {(rings || r.pausedAt) && <Line label="Paused" help="Stays on the list, makes no noise."><Switch label="Paused" value={r.pausedAt !== null} onChange={() => setOwn(togglePause(r, Date.now()))} /></Line>}
        </View>
        {!isNew && (
          <Strip style={{ marginTop: 18 }}>
            {r.completedAt ? <Key label="Put it back" icon="reopen" onPress={() => { saveFirst(); undone(r.id); onClose(); }} /> : <Key label="Done" icon="check" onPress={() => { saveFirst(); done([r.id]); onClose(); }} />}
            <Key label="Copy" icon="copy" onPress={() => { onClose(); copyReminder(final); }} />
            <Key label="Delete" icon="trash" tone="late" onPress={() => { drop('reminders', [r.id]); onClose(); }} />
          </Strip>
        )}
        {!isNew && r.doneCount > 0 && <T size="small" ink="quiet" style={{ marginTop: 12 }}>Finished {r.doneCount} {r.doneCount === 1 ? 'time' : 'times'} so far.</T>}
      </Fold>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  save: { justifyContent: 'space-between', paddingHorizontal: 18, gap: 16 },
  got: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 6, marginTop: -2, marginBottom: 6 },
  tag: { borderBottomWidth: 2 },
  literal: { paddingHorizontal: 8, marginVertical: -4 },
  block: { gap: 18, marginTop: 10 },
  nagTop: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  nagSays: { flex: 1, textAlign: 'right' },
  nagKey: { minHeight: 48, paddingHorizontal: 0 },
  rules: { borderTopWidth: 1, marginTop: 14 },
});
