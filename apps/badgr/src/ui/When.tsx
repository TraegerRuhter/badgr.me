/** Picking a day and a time by tapping what you want, never by spinning a wheel past it. */
import { useContext, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  DAY_NAMES, MONTH_NAMES, addDays, appRules, atMinute, clockParts, dayNumber, make, minuteOfDay, monthGrid, parts, sayDate, sayMinute, shortDay, shortMonth, uses24h,
} from '@alarmed/core';
import { useNow } from '../state/clock';
import { useSettings } from '../state/store';
import { Fold, IconKey, Key, useHold } from './kit';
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
        <T weight="heavy" center style={styles.fill} aria-live="polite">{MONTH_NAMES[page.m]} {page.y}</T>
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
              <Key label={`${DAY_NAMES[parts(at).dow]} ${MONTH_NAMES[page.m]} ${d}${n === today ? ', today' : ''}`} tone="plain" on={on ? true : undefined} role="button" disabled={past} onPress={() => onPick(at)} style={[styles.day, n === today && !on && { borderWidth: 1.5, borderColor: t.color.accent }]}>
                <T weight={on || n === today ? 'heavy' : 'text'} color={on ? t.color.ground : undefined}>{d}</T>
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
  const cell = (key: string, text: string, say: string, on: boolean, go: () => void, cols: number) => (
    <View key={key} style={{ width: `${100 / cols}%`, padding: 2.5 }}>
      <Key label={say} on={on} role="radio" onPress={go} style={styles.pad}><T weight="digits" size="time" color={on ? t.color.ground : undefined}>{text}</T></Key>
    </View>
  );
  const hours = full ? Array.from({ length: 24 }, (_, i) => i) : [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  return (
    <View role="group" aria-label={label} style={{ gap: 10 }}>
      <View role="radiogroup" aria-label={`${label}: hour`} style={styles.pads}>
        {hours.map((x) => {
          const real = full ? x : (x % 12) + (pm ? 12 : 0);
          return cell(`h${x}`, String(x), `${x} ${full ? 'hours' : "o'clock"}`, real === h, () => onChange(real * 60 + m), full ? 8 : 6);
        })}
      </View>
      <View role="radiogroup" aria-label={`${label}: minutes`} style={styles.pads}>
        {Array.from({ length: 12 }, (_, i) => i * 5).map((x) => cell(`m${x}`, `:${String(x).padStart(2, '0')}`, `${x} minutes`, x === m, () => onChange(h * 60 + x), 6))}
      </View>
      <View style={styles.row}>
        <Key label="−1 min" say="One minute earlier" {...less} style={styles.fill} />
        {!full && <Key label="AM" role="radio" on={!pm} onPress={() => onChange((h % 12) * 60 + m)} style={styles.fill} />}
        {!full && <Key label="PM" role="radio" on={pm} onPress={() => onChange(((h % 12) + 12) * 60 + m)} style={styles.fill} />}
        <Key label="+1 min" say="One minute later" {...more} style={styles.fill} />
      </View>
    </View>
  );
}

/** The whole question of when: a big clock you can tap, four usual times, two weeks of days. */
export function WhenPicker({ at, onChange, past = false, children }: { /** Goes right under the time. */ children?: ReactNode; at: number | null; onChange: (at: number) => void; /** It's meant to be in the past, like the day you moved in. */ past?: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const now = useNow();
  const [open, setOpen] = useState<'time' | 'month' | null>(null);
  const shown = at ?? atMinute(now, s['time.morning']);
  const c = clockParts(minuteOfDay(shown), s);
  const { quickTimes } = appRules(s);
  const tight = useContext(Tight);
  const clock = t.type.huge * 1.3;
  const today = dayNumber(now);
  const gone = !past && at !== null && at <= now;
  const dayName = at === null ? 'No day yet' : dayNumber(at) === today ? 'Today' : dayNumber(at) === today + 1 ? 'Tomorrow' : dayNumber(at) === today - 1 ? 'Yesterday' : DAY_NAMES[parts(at).dow];
  /** A usual time that has already passed today means tomorrow. */
  const quick = (minute: number) => {
    // On something left over from yesterday, "5 PM" is about today.
    let to = atMinute(at === null || gone ? Math.max(now, at ?? now) : at, minute);
    if (!past && to <= now && dayNumber(to) === today) to = atMinute(addDays(now, 1), minute);
    onChange(to);
  };
  return (
    <View style={{ gap: 16 }}>
      <View style={styles.big}>
        <Key label={`Time, ${c.digits} ${c.suffix}. Change it`} tone="plain" expanded={open === 'time'} onPress={() => { if (tight) stopTyping(); setOpen(open === 'time' && !tight ? null : 'time'); }} style={styles.clock}>
          <T size="huge" weight="digits" color={at === null ? t.color.quiet : gone ? t.color.late : t.color.text} style={{ fontSize: clock, lineHeight: clock }}>{c.digits}</T>
          {c.suffix ? <T size="head" weight="digits" ink="quiet" style={{ marginBottom: 8 }}>{c.suffix}</T> : null}
        </Key>
        <Key label={`Date, ${dayName}, ${sayDate(shown, now, s, false)}. Change it`} tone="plain" expanded={open === 'month'} onPress={() => (tight ? stopTyping() : setOpen(open === 'month' ? null : 'month'))} style={styles.date}>
          <T size="head" weight="strong" numberOfLines={1}>{dayName}</T>
          <T size="small" ink={gone ? 'late' : 'quiet'} numberOfLines={1}>{gone ? 'Already past' : sayDate(shown, now, s, false)}</T>
        </Key>
        {tight && <Key label="Change" say="Change the time, the day or the place" size="small" tone="ghost" onPress={stopTyping} style={styles.change} />}
      </View>
      <Fold open={open === 'time' && !tight}><View style={styles.below}><TimePad value={minuteOfDay(shown)} onChange={(m) => onChange(atMinute(at ?? now, m))} /></View></Fold>
      <Fold open={open === 'month' && !tight}><View style={styles.below}><MonthGrid value={at} onPick={(d) => { onChange(onDay(d, at, s)); setOpen(null); }} /></View></Fold>
      {children}
      {!tight && (
        <View style={{ gap: 8 }}>
          <View style={styles.row} role="group" aria-label="Usual times">
            {quickTimes.map((m, i) => {
              const p = clockParts(m, s);
              return <Key key={i} label={sayMinute(m, s)} on={at !== null && minuteOfDay(at) === m ? true : undefined} role="button" onPress={() => quick(m)} style={styles.quick}><T weight="digits" size="head" color={at !== null && minuteOfDay(at) === m ? t.color.ground : undefined}>{p.digits}{p.suffix ? ` ${p.suffix}` : ''}</T></Key>;
            })}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.strip} contentContainerStyle={styles.stripIn} role="group" aria-label="Days">
            {Array.from({ length: 14 }, (_, i) => {
              const d = addDays(now, i);
              const p = parts(d);
              const on = at !== null && dayNumber(at) === dayNumber(d);
              return (
                <Key key={i} label={i === 0 ? 'Today' : i === 1 ? `Tomorrow, ${DAY_NAMES[p.dow]}` : `${DAY_NAMES[p.dow]} ${MONTH_NAMES[p.mo]} ${p.d}`} on={on ? true : undefined} role="button" onPress={() => onChange(onDay(d, at, s))} style={styles.stripKey}>
                  <T size="small" color={on ? t.color.ground : t.color.quiet}>{i === 0 ? 'Today' : p.d === 1 ? shortMonth(p.mo) : shortDay(p.dow)}</T>
                  <T size="time" weight="digits" color={on ? t.color.ground : undefined}>{p.d}</T>
                </Key>
              );
            })}
            <Key label="Pick from a calendar" onPress={() => setOpen('month')} icon="calendar" hideLabel style={styles.stripKey} />
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  monthTop: { flexDirection: 'row', alignItems: 'center' },
  cell: { flex: 1 },
  seventh: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 1 },
  day: { width: 44, height: 44, borderRadius: 22, paddingHorizontal: 0, paddingVertical: 0 },
  pads: { flexDirection: 'row', flexWrap: 'wrap', margin: -2.5 },
  pad: { paddingHorizontal: 0, minHeight: 46 },
  big: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: -6 },
  clock: { alignItems: 'flex-end', gap: 4, paddingHorizontal: 6, paddingVertical: 2 },
  date: { flexDirection: 'column', alignItems: 'flex-start', gap: 1, flexShrink: 1, paddingHorizontal: 8 },
  below: { paddingBottom: 6 },
  quick: { flex: 1, paddingHorizontal: 2 },
  strip: { marginHorizontal: -18, flexGrow: 0 },
  stripIn: { paddingHorizontal: 18, gap: 6 },
  change: { marginLeft: 'auto' },
  stripKey: { width: 54, flexDirection: 'column', gap: 0, paddingHorizontal: 0, minHeight: 58 },
});
