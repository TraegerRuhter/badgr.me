/** Bigger pieces the editors and Settings share. */
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  MELODIES, MELODY_GROUPS, NO_MELODY, addItems, isChecklist, melodyName, parseChecklist, parseTimer, sayDuration, soundPlan, step, toChecklist, toPlain, toggleItem, writeChecklist, type Num,
} from '@alarmed/core';
import { feel } from '../device/feel';
import { play } from '../device/sound';
import { useSettings } from '../state/store';
import { Icon } from './Icon';
import { Field, Fold, IconKey, Key, Segments, Stepper } from './kit';
import { T, useTheme } from './theme';

/** A line that says what's set, and opens to change it. */
export function Rule({ label, value, open, onToggle, children, off }: { label: string; value: string; open: boolean; onToggle: () => void; children: ReactNode; off?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: t.color.line }}>
      <Pressable role="button" aria-expanded={open} onPress={() => { feel('tap'); onToggle(); }} style={styles.rule}>
        <T weight="strong" size="head">{label}</T>
        <T ink={open ? 'text' : 'quiet'} style={[styles.value, off && { opacity: 0.75 }]} numberOfLines={open ? 4 : 2}>{value}</T>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Icon name="chevron" size={18} color={t.color.quiet} /></View>
      </Pressable>
      <Fold open={open}><View style={styles.inside}>{children}</View></Fold>
    </View>
  );
}

/** Something with its control at the end of the line. */
export function Line({ label, help, children, stack }: { label: string; help?: string; children: ReactNode; stack?: boolean }) {
  return (
    <View style={[styles.line, stack && styles.stack]}>
      <View style={stack ? undefined : styles.fill}>
        <T>{label}</T>
        {help ? <T size="small" ink="quiet">{help}</T> : null}
      </View>
      {children}
    </View>
  );
}

/** "1h30", "90", "45 sec" → minutes, or null. A bare number is minutes. */
export const readMinutes = (text: string): number | null => {
  const got = parseTimer(text);
  return got ? got.seconds / 60 : null;
};

export function Minutes({ label, value, stops, min = 1, max, onChange }: { label: string; value: number; stops: readonly number[]; min?: number; max?: number; onChange: (v: number) => void }) {
  const top = max ?? stops[stops.length - 1];
  const to = (dir: 1 | -1) => onChange(step({ stops, min, max: top } as unknown as Num, value, dir));
  return (
    <Stepper
      label={label}
      value={sayDuration(value)}
      onStep={to}
      atMin={value <= stops[0]}
      atMax={value >= stops[stops.length - 1]}
      live
      typed={value % 60 === 0 ? `${value / 60}h` : String(value)}
      hint="1h30"
      onType={(x) => {
        const v = readMinutes(x);
        if (v !== null) onChange(Math.min(top, Math.max(min, v)));
      }}
    />
  );
}
export function Count({ label, value, min = 1, max = 999, onChange, say }: { label: string; value: number; min?: number; max?: number; onChange: (v: number) => void; say?: (n: number) => string }) {
  return (
    <Stepper
      label={label}
      value={say ? say(value) : String(value)}
      onStep={(d) => onChange(Math.min(max, Math.max(min, value + d)))}
      atMin={value <= min}
      atMax={value >= max}
      live
      typed={String(value)}
      onType={(x) => {
        const v = Math.round(Number(x.replace(/[^\d.-]/g, '')));
        if (Number.isFinite(v) && x.trim()) onChange(Math.min(max, Math.max(min, v)));
      }}
    />
  );
}

/** Hear it as you choose it. */
export function MelodyPicker({ label, value, onChange, fallback, silent }: { label: string; value: string | null; onChange: (id: string | null) => void; fallback?: string; silent?: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const pickIt = (id: string | null) => {
    onChange(id);
    const hear = id ?? fallback;
    if (hear && hear !== NO_MELODY) void play(hear, { ...soundPlan(s), loops: 1, fadeMs: 0 });
  };
  const row = (id: string | null, name: string, note?: string) => {
    const on = value === id;
    return (
      <Pressable key={id ?? 'default'} role="radio" aria-checked={on} aria-label={name} onPress={() => pickIt(id)} style={({ pressed }) => [styles.tune, pressed && { opacity: 0.6 }]}>
        <View style={[styles.radio, { borderColor: on ? t.color.accent : t.color.quiet }]}>{on && <View style={[styles.radioDot, { backgroundColor: t.color.accent }]} />}</View>
        <T weight={on ? 'strong' : 'text'} numberOfLines={1} style={styles.fill}>{name}{note ? <T ink="quiet">{`  ${note}`}</T> : null}</T>
      </Pressable>
    );
  };
  return (
    <View role="radiogroup" aria-label={label} style={{ gap: 4 }}>
      {fallback !== undefined && row(null, 'Same as Settings', melodyName(fallback))}
      {silent && row(NO_MELODY, 'Silent')}
      {MELODY_GROUPS.map((g) => (
        <View key={g}>
          <T size="small" weight="strong" ink="quiet" style={{ marginTop: 8 }}>{g}</T>
          <View style={styles.tunes}>{MELODIES.filter((m) => m.group === g).map((m) => <View key={m.id} style={styles.half}>{row(m.id, m.name)}</View>)}</View>
        </View>
      ))}
    </View>
  );
}

/** Notes, or a list to tick off. Switching keeps every word. */
export function NotesBox({ value, onChange, mode, onMode, onLoose, autoFocus }: {
  value: string;
  onChange: (v: string) => void;
  mode: 'plain' | 'checklist';
  onMode: (m: 'plain' | 'checklist') => void;
  /** What's in the box for the next item. On a phone, pressing Save doesn't leave the box, so whoever saves has to know. */
  onLoose: (text: string) => void;
  autoFocus?: boolean;
}) {
  const t = useTheme();
  const [next, setText] = useState('');
  const setNext = (text: string) => {
    setText(text);
    onLoose(text);
  };
  const items = mode === 'checklist' ? parseChecklist(isChecklist(value) || !value.trim() ? value : toChecklist(value)) : [];
  const write = (list: { text: string; done: boolean }[]) => onChange(writeChecklist(list));
  const addItem = () => {
    if (!next.trim()) return;
    onChange(addItems(value, next));
    setNext('');
  };
  return (
    <View style={{ gap: 10 }}>
      <Segments
        label="Kind of notes"
        value={mode}
        options={[{ value: 'plain', label: 'Plain text', icon: 'note' }, { value: 'checklist', label: 'Checklist', icon: 'check' }]}
        onChange={(m) => {
          onMode(m);
          onChange(m === 'checklist' ? toChecklist(value) : toPlain(next.trim() ? addItems(value, next) : value));
          if (next) setNext('');
        }}
      />
      {mode === 'plain' ? (
        <Field label="Notes" multiline autoFocus={autoFocus} value={value} onChangeText={onChange} placeholder="Anything worth remembering" />
      ) : (
        <View>
          {items.map((it, i) => (
            <View key={i} style={styles.item}>
              <Pressable role="checkbox" aria-checked={it.done} aria-label={it.text || `Item ${i + 1}`} onPress={() => { feel('tick'); onChange(toggleItem(writeChecklist(items), i)); }} style={styles.box}>
                <View style={[styles.square, { borderColor: it.done ? t.color.good : t.color.quiet, backgroundColor: it.done ? t.color.good : 'transparent' }]}>{it.done && <Icon name="check" size={16} color={t.color.ground} />}</View>
              </Pressable>
              <Field label={`Item ${i + 1}`} value={it.text} onChangeText={(text) => write(items.map((x, j) => (j === i ? { ...x, text } : x)))} style={[styles.itemText, it.done && { textDecorationLine: 'line-through', color: t.color.quiet }]} />
              {i > 0 && <IconKey icon="up" label={`Move item ${i + 1} up`} size={18} color={t.color.quiet} onPress={() => write(items.map((x, j) => (j === i - 1 ? items[i] : j === i ? items[i - 1] : x)))} />}
              <IconKey icon="close" label={`Remove item ${i + 1}`} size={18} color={t.color.quiet} onPress={() => write(items.filter((_, j) => j !== i))} />
            </View>
          ))}
          <View style={styles.item}>
            <View style={styles.box}><Icon name="plus" size={20} color={t.color.quiet} /></View>
            <Field label="Add an item" autoFocus={autoFocus && !items.length} value={next} onChangeText={setNext} onSubmitEditing={addItem} onBlur={addItem} submitBehavior="submit" returnKeyType="next" placeholder="Add an item" style={styles.itemText} />
            {next.trim() ? <Key label="Add" size="small" onPress={addItem} /> : null}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingVertical: 8 },
  value: { flex: 1, textAlign: 'right' },
  inside: { paddingBottom: 16, paddingTop: 2, gap: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  stack: { flexDirection: 'column', alignItems: 'stretch', gap: 6 },
  tunes: { flexDirection: 'row', flexWrap: 'wrap' },
  half: { width: '50%' },
  tune: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, paddingRight: 6 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 11, height: 11, borderRadius: 6 },
  item: { flexDirection: 'row', alignItems: 'center' },
  box: { width: 40, height: 44, justifyContent: 'center' },
  square: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  itemText: { flex: 1, backgroundColor: 'transparent', paddingHorizontal: 4 },
});
