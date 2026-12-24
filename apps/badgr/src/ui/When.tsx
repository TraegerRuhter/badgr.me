/** Picking a day and a time by tapping what you want, never by spinning a wheel past it. */
import { useContext, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  DAY_NAMES, MONTH_NAMES, addDays, appRules, atMinute, clockParts, dayLoad, dayNumber, make, minuteOfDay, monthGrid, parts, sayDate, sayDay, sayMinute, shortDay, shortMonth, uses24h,
} from '@alarmed/core';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { Fold, IconKey, Key, Strip, useHold } from './kit';
import { Ruler, type RulerProps } from './Tape';
import { Tight } from './Sheet';
import { stopTyping } from '../device/modal';
import { T, useTheme } from './theme';

/** Today's date with a time on it, or the time already chosen on another date. */
const onDay = (day: number, at: number | null, s: { 'time.morning': number }): number => atMinute(day, at === null ? s['time.morning'] : minuteOfDay(at));

export function MonthGrid({ value, onPick, min }: { value: number | null; onPick: (day: number) => void; min?: number }) {
  const t = useTheme();
  const s = useSettings();
  const now = useNow();
  const start = parts(value ?? now);
  const month = start.y * 12 + start.mo;
  const [page, setPage] = useState({ y: start.y, m: start.mo });
  // Picked somewhere else, like from the days below: turn to where it is now.
  const [turned, setTurned] = useState(month);
  if (value !== null && turned !== month) {
    setTurned(month);
    setPage({ y: start.y, m: start.mo });
  }
  const week = Number(s['time.weekStart']);
  const grid = monthGrid(page.y, page.m, week);
  const go = (n: number) => {
    const m = page.y * 12 + page.m + n;
    setPage({ y: Math.floor(m / 12), m: ((m % 12) + 12) % 12 });
  };
  const today = dayNumber(now);
  const chosen = value === null ? null : dayNumber(value);
  return (
    <View role="group" aria-label="Calendar" style={{ gap: 2 }}>
      <View style={styles.monthTop}>
        <IconKey icon="back" label="Month before" onPress={() => go(-1)} />
        <T weight="label" center style={styles.fill} aria-live="polite">{MONTH_NAMES[page.m]} {page.y}</T>
        <View style={{ transform: [{ rotate: '180deg' }] }}><IconKey icon="back" label="Month after" onPress={() => go(1)} /></View>
      </View>
      <View style={styles.row} aria-hidden>
        {Array.from({ length: 7 }, (_, i) => <T key={i} size="small" ink="quiet" center style={styles.cell}>{shortDay((week + i) % 7).slice(0, 2)}</T>)}
      </View>
      <View style={styles.wrap}>
        {grid.map((d, i) => {
          if (d === null) return <View key={i} style={styles.seventh} />;
          const at = make(page.y, page.m, d, 12);
          const n = dayNumber(at);
          const on = n === chosen;
          const past = min !== undefined && n < dayNumber(min);
          return (
            <View key={i} style={styles.seventh}>
              <Key label={`${DAY_NAMES[parts(at).dow]} ${MONTH_NAMES[page.m]} ${d}${n === today ? ', today' : ''}`} tone="plain" on={on ? true : undefined} role="button" disabled={past} onPress={() => onPick(at)} style={[styles.day, n === today && !on && { borderWidth: 1, borderColor: t.color.text }]}>
                <T weight={on || n === today ? 'label' : 'text'} color={on ? t.color.ground : undefined}>{d}</T>
              </Key>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Hours, minutes in fives, and one more minute either way. */
export function TimePad({ value, onChange, label = 'Time' }: { value: number; onChange: (minute: number) => void; label?: string }) {
  const s = useSettings();
  const t = useTheme();
  const h = Math.floor(value / 60);
  const m = value % 60;
  const full = uses24h(s);
  const pm = h >= 12;
  const less = useHold(() => onChange((value + 1439) % 1440));
  const more = useHold(() => onChange((value + 1) % 1440));
  const cell = (key: string, text: string, say: string, on: boolean, go: () => void) => (
    <Key key={key} label={say} on={on} role="radio" onPress={go} style={styles.pad}><T weight="digits" size="time" color={on ? t.color.ground : undefined}>{text}</T></Key>
  );
  const hours = full ? Array.from({ length: 24 }, (_, i) => i) : [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  return (
    <View role="group" aria-label={label} style={{ gap: 10 }}>
      <Strip role="radiogroup" label={`${label}: hour`} cols={full ? 8 : 6}>
        {hours.map((x) => {
          const real = full ? x : (x % 12) + (pm ? 12 : 0);
          return cell(`h${x}`, String(x), `${x} ${full ? 'hours' : "o'clock"}`, real === h, () => onChange(real * 60 + m));
        })}
      </Strip>
      <Strip role="radiogroup" label={`${label}: minutes`} cols={6}>
        {Array.from({ length: 12 }, (_, i) => i * 5).map((x) => cell(`m${x}`, `:${String(x).padStart(2, '0')}`, `${x} minutes`, x === m, () => onChange(h * 60 + x)))}
      </Strip>
      <Strip>
        <Key label="−1 min" say="One minute earlier" {...less} />
        {!full && <Key label="AM" role="radio" on={!pm} onPress={() => onChange((h % 12) * 60 + m)} />}
        {!full && <Key label="PM" role="radio" on={pm} onPress={() => onChange(((h % 12) + 12) * 60 + m)} />}
        <Key label="+1 min" say="One minute later" {...more} />
      </Strip>
    </View>
  );
}

/** The whole question of when: a big clock, the hours to slide under it, four usual times, two weeks of days. */
export function WhenPicker({ at, onChange, past = false, follow, id, children }: { /** Goes right under the time. */ children?: ReactNode; at: number | null; onChange: (at: number) => void; /** It's meant to be in the past, like the day you moved in. */ past?: boolean } & Pick<RulerProps, 'follow' | 'id'>) {
  const t = useTheme();
  const s = useSettings();
  const now = useNow();
  const [open, setOpen] = useState<'time' | 'month' | null>(null);
  /** Under the needle while it's still being slid. */
  const [live, setLive] = useState<number | null>(null);
  const set = live ?? at;
  const shown = set ?? atMinute(now, s['time.morning']);
  const c = clockParts(minuteOfDay(shown), s);
  const { quickTimes, ruler } = appRules(s);
  const tight = useContext(Tight);
  /** How much is on each day already. */
  const reminders = use((x) => x.doc.reminders);
  const busy = useMemo(() => dayLoad(reminders, id), [reminders, id]);
  const clock = t.type.huge * 1.55;
  const today = dayNumber(now);
  const gone = !past && set !== null && set <= now;
  /** The same word the list will use for it, which after midnight isn't always the calendar's. */
  const near = (x: number) => /^(Today|Tomorrow|Yesterday)$/.exec(sayDay(x, now, s))?.[0];
  const dayName = set === null ? 'No day yet' : near(shown) ?? DAY_NAMES[parts(shown).dow];
  /** A usual time that has already passed today means tomorrow. */
  const quick = (minute: number) => {
    // On something left over from yesterday, "5 PM" is about today.
    let to = atMinute(at === null || gone ? Math.max(now, at ?? now) : at, minute);
    if (!past && to <= now && dayNumber(to) === today) to = atMinute(addDays(now, 1), minute);
    onChange(to);
  };
  return (
    <View style={{ gap: tight ? 14 : 16 }}>
      <View>
        <View style={styles.big}>
          <Key label={`Time, ${c.digits} ${c.suffix}. Change it`} tone="plain" expanded={open === 'time'} onPress={() => { if (tight) stopTyping(); setOpen(open === 'time' && !tight ? null : 'time'); }} style={styles.clock}>
            <T size="huge" weight="digits" color={at === null ? t.color.quiet : gone ? t.color.late : t.color.text} style={{ fontSize: clock, lineHeight: clock, marginVertical: clock * -0.04 }}>{c.digits}</T>
            {c.suffix ? <T size="time" weight="digits" ink="quiet" style={{ marginBottom: clock * 0.06 }}>{c.suffix}</T> : null}
          </Key>
          <Key label={`Date, ${dayName}, ${sayDate(shown, now, s, false)}. Change it`} tone="plain" expanded={open === 'month'} onPress={() => (tight ? stopTyping() : setOpen(open === 'month' ? null : 'month'))} style={styles.date}>
            <T size="title" weight="label" numberOfLines={1} style={{ fontSize: Math.min(t.type.title * t.labelScale, clock > 80 ? 25 : 33) }}>{dayName}</T>
            <T size="small" ink={gone ? 'late' : 'quiet'} numberOfLines={1}>{gone ? 'Already past' : sayDate(shown, now, s, false)}</T>
          </Key>
          {tight && <Key label="Change" say="Change the time, the day or the place" onPress={stopTyping} style={styles.change} />}
        </View>
        {!tight && ruler && <View style={styles.ruler}><Ruler at={at ?? shown} onChange={onChange} onLive={setLive} follow={at === null ? undefined : follow} id={id} past={past} /></View>}
      </View>
      <Fold open={open === 'time' && !tight}><View style={styles.below}><TimePad value={minuteOfDay(shown)} onChange={(m) => onChange(atMinute(at ?? now, m))} /></View></Fold>
      <Fold open={open === 'month' && !tight}><View style={styles.below}><MonthGrid value={at} onPick={(d) => { onChange(onDay(d, at, s)); setOpen(null); }} /></View></Fold>
      {children}
      {!tight && (
        <View style={styles.wide}>
          <Strip flush label="Usual times" cols={t.type.time > 28 ? 2 : undefined} style={{ borderBottomWidth: 0 }}>
            {quickTimes.map((m, i) => {
              const p = clockParts(m, s);
              const on = at !== null && minuteOfDay(at) === m;
              return <Key key={i} label={sayMinute(m, s)} on={on ? true : undefined} role="button" onPress={() => quick(m)} style={styles.quick}><T weight="digits" size="time" color={on ? t.color.ground : undefined} numberOfLines={1}>{p.digits}{p.suffix ? <T weight="digits" size="small" color={on ? t.color.ground : t.color.quiet}>{` ${p.suffix}`}</T> : null}</T></Key>;
            })}
          </Strip>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={[styles.strip, { borderColor: t.color.edge }]} role="group" aria-label="Days">
            {Array.from({ length: 14 }, (_, i) => {
              const d = addDays(now, i);
              const p = parts(d);
              const on = at !== null && dayNumber(at) === dayNumber(d);
              const n = near(onDay(d, at, s));
              const name = n === 'Today' ? n : `${n === 'Tomorrow' ? 'Tomorrow, ' : ''}${DAY_NAMES[p.dow]}${n ? '' : ` ${MONTH_NAMES[p.mo]} ${p.d}`}`;
              return (
                <Key key={i} tone="plain" label={name} say={`${name}${busy[dayNumber(d)] ? `, ${busy[dayNumber(d)]} already` : ''}`} on={on ? true : undefined} role="button" onPress={() => onChange(onDay(d, at, s))} style={[styles.stripKey, i > 0 && { borderLeftWidth: 1, borderColor: t.color.edge }]}>
                  <T size="small" weight="label" color={on ? t.color.ground : t.color.quiet} numberOfLines={1}>{n === 'Today' ? n : p.d === 1 ? shortMonth(p.mo) : shortDay(p.dow)}</T>
                  <T size="time" weight="digits" color={on ? t.color.ground : undefined}>{p.d}</T>
                  <View style={styles.load}>{Array.from({ length: Math.min(6, busy[dayNumber(d)] ?? 0) }, (_, k) => <View key={k} style={[styles.one, { backgroundColor: on ? t.color.ground : t.color.fill }]} />)}</View>
                </Key>
              );
            })}
            <Key label="Pick from a calendar" tone="plain" onPress={() => setOpen('month')} icon="calendar" hideLabel style={[styles.stripKey, { borderLeftWidth: 1, borderColor: t.color.edge }]} />
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  monthTop: { flexDirection: 'row', alignItems: 'center' },
  cell: { flex: 1 },
  seventh: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 1 },
  day: { width: 44, height: 44, paddingHorizontal: 0, paddingVertical: 0 },
  pad: { minHeight: 46 },
  big: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: -6 },
  clock: { alignItems: 'flex-end', gap: 4, paddingHorizontal: 6, paddingVertical: 2 },
  date: { flexDirection: 'column', alignItems: 'flex-start', gap: 1, flexShrink: 1, paddingHorizontal: 8 },
  below: { paddingBottom: 6 },
  /** From one side of the sheet to the other. */
  wide: { marginHorizontal: -18 },
  ruler: { marginHorizontal: -18, marginTop: 8 },
  quick: { minHeight: 50 },
  strip: { flexGrow: 0, borderTopWidth: 1, borderBottomWidth: 1 },
  change: { marginLeft: 'auto' },
  stripKey: { width: 58, flexDirection: 'column', gap: 0, paddingHorizontal: 0, paddingVertical: 5, minHeight: 64 },
  load: { flexDirection: 'row', gap: 2, height: 5, marginTop: 3 },
  one: { width: 2, height: 5 },
});
