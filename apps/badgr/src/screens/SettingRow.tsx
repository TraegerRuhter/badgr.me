/** One setting. The table says what kind it is; this draws the right control and wires it to the store. */
import { memo, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  DEFAULTS, REGISTRY, isTimeZone, readDistance, sayClock, sayMinute, step, theme, type Def, type Key as SettingKey, type Settings,
} from '@alarmed/core';
import { feel } from '../device/feel';
import { usesMiles } from '../device/locale';
import { get, setting, use, useSettings } from '../state/store';
import { Icon } from '../ui/Icon';
import { Field, IconKey, Key, Segments, Stepper, Switch } from '../ui/kit';
import { MelodyPicker, Minutes, Rule, readMinutes } from '../ui/parts';
import { sayNumber, sayValue } from '../ui/sayValue';
import { T, useTheme } from '../ui/theme';
import { TimePad } from '../ui/When';

export const isShown = (key: SettingKey): boolean => {
  const on = (REGISTRY[key] as Def).on;
  return !on || on === (process.env.EXPO_OS === 'web' ? 'web' : 'ios');
};

const ZONES: string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone');
  } catch {
    // Older engines can check a zone but not list them.
    return ['America/Los_Angeles', 'America/Denver', 'America/Phoenix', 'America/Chicago', 'America/New_York', 'America/Anchorage', 'Pacific/Honolulu', 'America/Halifax', 'America/Sao_Paulo', 'UTC', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Athens', 'Africa/Cairo', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Bangkok', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Perth', 'Australia/Sydney', 'Pacific/Auckland'].filter(isTimeZone);
  }
})();

export const SettingRow = memo(function SettingRow({ id, from }: { id: SettingKey; from?: string }) {
  const t = useTheme();
  const s = useSettings();
  const changed = use((x) => id in x.doc.settings.values);
  const [open, setOpen] = useState(false);
  const d = REGISTRY[id] as Def;
  const v = s[id];
  const set = (x: unknown) => setting(id, x as Settings[typeof id]);
  const reset = changed ? (
    <Pressable role="button" aria-label={`Reset to ${sayValue(id, DEFAULTS)}: ${d.label}`} onPress={() => { feel('tick'); set(DEFAULTS[id]); }} hitSlop={6} style={styles.reset}>
      <Icon name="reopen" size={14} color={t.color.accent} />
      <T size="small" weight="strong" ink="accent">Reset to {sayValue(id, DEFAULTS)}</T>
    </Pressable>
  ) : null;
  const where = from ? <T size="small" ink="quiet">{from}</T> : null;
  const frame = (control: React.ReactNode, stack = false) => (
    <View testID={`set-${id}`} style={[styles.row, { borderBottomColor: t.color.line }]}>
      {where}
      <View style={[styles.line, stack && styles.stack]}>
        <View style={stack ? undefined : styles.fill}>
          <T weight="strong" size="head">{d.label}</T>
          {d.help ? <T size="small" ink="quiet">{d.help}</T> : null}
        </View>
        {control}
      </View>
      {reset}
    </View>
  );
  const fold = (inside: React.ReactNode) => (
    <View testID={`set-${id}`}>
      {where && <View style={{ paddingTop: 8 }}>{where}</View>}
      <Rule label={d.label} value={sayValue(id, s)} open={open} onToggle={() => setOpen(!open)}>
        {d.help ? <T size="small" ink="quiet">{d.help}</T> : null}
        {inside}
      </Rule>
      {reset && <View style={{ marginTop: -4 }}>{reset}</View>}
    </View>
  );

  switch (d.kind) {
    case 'toggle':
      return frame(<Switch label={d.label} value={v as boolean} onChange={set} />);

    case 'number': {
      const n = v as number;
      const stops = [...d.stops].sort((a, b) => a - b);
      return frame(
        <Stepper
          label={d.label}
          value={sayNumber(d, n, s)}
          onStep={(dir) => set(step(d, n, dir))}
          atMin={step(d, n, -1) === n}
          atMax={step(d, n, 1) === n}
          typed={d.unit === 'meters' ? sayNumber(d, n, s) : d.unit === 'percent' ? String(Math.round(n * 100)) : d.unit === 'min' && n % 60 === 0 && n > 0 ? `${n / 60}h` : String(n)}
          onType={(text) => {
            const plain = Number(text.replace(/[^\d.-]/g, ''));
            const x = d.unit === 'min' ? (readMinutes(text) ?? (plain === 0 ? 0 : NaN)) : d.unit === 'percent' ? plain / 100 : d.unit === 'meters' ? Math.round(readDistance(text, s, usesMiles) ?? NaN) : plain;
            if (text.trim() && Number.isFinite(x)) set(Math.min(Math.max(x, stops[0]), stops[stops.length - 1]));
          }}
        />,
      );
    }

    case 'pick': {
      const plain = d.options.every((o) => !o.note);
      if (plain && d.options.length <= 3 && d.options.every((o) => o.label.length <= 16)) return frame(<Segments label={d.label} options={d.options} value={v as string} onChange={set} />, true);
      return fold(
        <View role="radiogroup" aria-label={d.label}>
          {d.options.map((o) => {
            const on = o.value === v;
            return (
              <Pressable key={o.value} role="radio" aria-checked={on} aria-label={o.label} onPress={() => { feel('tick'); set(o.value); }} style={({ pressed }) => [styles.option, pressed && { opacity: 0.6 }]}>
                <View style={[styles.radio, { borderColor: on ? t.color.accent : t.color.quiet }]}>{on && <View style={[styles.dot, { backgroundColor: t.color.accent }]} />}</View>
                <View style={styles.fill}>
                  <T weight={on ? 'strong' : 'text'}>{o.label}</T>
                  {o.note ? <T size="small" ink="quiet">{o.note}</T> : null}
                </View>
                {id === 'look.coat' && <Swatch coat={o.value as Settings['look.coat']} />}
              </Pressable>
            );
          })}
        </View>,
      );
    }

    case 'clock':
      return fold(<TimePad label={d.label} value={v as number} onChange={set} />);

    case 'numbers':
      return fold(<Many id={id} value={v as readonly number[]} onChange={set} />);

    case 'melody':
      return fold(<MelodyPicker label={d.label} value={v as string} silent onChange={(m) => m && set(m)} />);

    case 'text':
      return frame(<TextSetting id={id} key={v as string} label={d.label} value={v as string} secret={d.secret} url={d.check === 'url'} placeholder={d.placeholder} max={d.maxLength} onChange={set} />, true);

    case 'lines':
      return frame(<LinesSetting id={id} key={(v as string[]).join('\n')} label={d.label} value={v as readonly string[]} placeholder={d.placeholder} onChange={set} />, true);

    case 'zone':
      return fold(<ZoneSetting value={v as string} onChange={set} />);
  }
});

function Swatch({ coat }: { coat: Settings['look.coat'] }) {
  const s = useSettings();
  const t = useTheme();
  const c = theme({ ...s, 'look.coat': coat }, { dark: t.color.dark, reduceMotion: true }).color;
  return (
    <View aria-hidden style={[styles.swatch, { backgroundColor: c.ground, borderColor: t.color.line }]}>
      <View style={{ width: 5, backgroundColor: c.stripe }} />
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.accent, alignSelf: 'center' }} />
      <View style={{ width: 12, height: 5, borderRadius: 2, backgroundColor: c.text, alignSelf: 'center' }} />
    </View>
  );
}

/** Several of the same thing: four usual times, six snooze lengths. */
function Many({ id, value, onChange }: { id: SettingKey; value: readonly number[]; onChange: (v: number[]) => void }) {
  const s = useSettings();
  const t = useTheme();
  const d = REGISTRY[id] as Extract<Def, { kind: 'numbers' }>;
  const [at, setAt] = useState(0);
  const put = (i: number, n: number) => onChange(value.map((x, j) => (j === i ? n : x)));
  const free = !('exactly' in d.size);
  const [lo, hi] = 'exactly' in d.size ? [d.size.exactly, d.size.exactly] : [d.size.from, d.size.to];
  if (d.as === 'clock') {
    return (
      <View style={{ gap: 12 }}>
        <Segments label="Which one" value={at} onChange={setAt} options={value.map((n, i) => ({ value: i, label: sayMinute(n, s) }))} />
        <TimePad label={d.label} value={value[at]} onChange={(n) => put(at, n)} />
      </View>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      {value.map((n, i) => (
        <View key={i} style={styles.many}>
          <View style={styles.fill}>
            {d.as === 'seconds' ? (
              <Stepper
                wide
                label={`${d.label} ${i + 1}`}
                value={sayClock(n * 1000)}
                onStep={(dir) => put(i, stepSeconds(n, dir))}
                atMin={n <= d.min}
                atMax={n >= d.max}
                typed={sayClock(n * 1000)}
                hint="1:30"
                onType={(x) => { const m = readMinutes(x); if (m !== null) put(i, Math.round(m * 60)); }}
              />
            ) : <Minutes label={`${d.label} ${i + 1}`} value={n} min={d.min} max={d.max} stops={[1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440, 2880, 4320, 10080, 20160].filter((x) => x <= d.max)} onChange={(x) => put(i, x)} />}
          </View>
          {free && value.length > lo && <IconKey icon="close" label={`Remove ${i + 1}`} color={t.color.quiet} onPress={() => onChange(value.filter((_, j) => j !== i))} />}
        </View>
      ))}
      {free && value.length < hi && <Key label="Add one" icon="plus" tone="ghost" onPress={() => onChange([...value, value[value.length - 1] ?? d.min])} />}
    </View>
  );
}
const stepSeconds = (n: number, dir: 1 | -1): number => {
  const by = n < 60 || (n === 60 && dir < 0) ? 5 : n < 300 || (n === 300 && dir < 0) ? 30 : n < 3600 || (n === 3600 && dir < 0) ? 60 : 900;
  return Math.max(5, Math.min(86_400, n + dir * by));
};

/**
 * Leaving a box saves it, and so does shutting the page it's on: a phone doesn't always say the box
 * was left first. Unless the setting has been changed by something else since, which then stands.
 */
function useLastWord(id: SettingKey, was: unknown, say: () => void): void {
  const latest = useRef(say);
  useEffect(() => {
    latest.current = say;
  });
  useEffect(() => () => {
    if (JSON.stringify(get().s[id]) === JSON.stringify(was)) latest.current();
    // Only on the way out: the row is keyed by its value, so a new value is a new box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Saved when you leave the box, not on every letter: half an address isn't an address. */
function TextSetting({ id, label, value, secret, url, placeholder, max, onChange }: { id: SettingKey; label: string; value: string; secret?: boolean; url?: boolean; placeholder?: string; max: number; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  const [show, setShow] = useState(false);
  const bad = url && text.trim() !== '' && !/^https?:\/\/[^\s/]+/.test(text.trim());
  const done = () => {
    if (!bad && text.trim() !== value) onChange(text.trim());
  };
  useLastWord(id, value, done);
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.many}>
        <Field label={label} value={text} onChangeText={setText} onBlur={done} onSubmitEditing={done} secureTextEntry={secret && !show} placeholder={placeholder} maxLength={max} autoCapitalize="none" autoCorrect={false} autoComplete="off" spellCheck={false} keyboardType={url ? 'url' : 'default'} style={styles.fill} />
        {secret && <Key label={show ? 'Hide' : 'Show'} size="small" tone="plain" onPress={() => setShow(!show)} />}
      </View>
      {bad && <T size="small" ink="late" role="alert">That needs to start with https://</T>}
    </View>
  );
}
function LinesSetting({ id, label, value, placeholder, onChange }: { id: SettingKey; label: string; value: readonly string[]; placeholder: string; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join('\n'));
  const done = () => {
    if (text !== value.join('\n')) onChange(text.split('\n').map((x) => x.trim()).filter(Boolean));
  };
  useLastWord(id, value, done);
  return <Field label={label} multiline value={text} onChangeText={setText} onBlur={done} placeholder={`${placeholder}\nOne to a line`} />;
}

function ZoneSetting({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTheme();
  const [q, setQ] = useState('');
  const want = q.trim().toLowerCase().replace(/\s+/g, '_');
  const hits = want ? ZONES.filter((z) => z.toLowerCase().includes(want)).slice(0, 8) : value ? [value] : [];
  const row = (z: string, name: string) => (
    <Pressable key={z || 'here'} role="radio" aria-checked={value === z} aria-label={name} onPress={() => { onChange(z); setQ(''); }} style={styles.option}>
      <View style={[styles.radio, { borderColor: value === z ? t.color.accent : t.color.quiet }]}>{value === z && <View style={[styles.dot, { backgroundColor: t.color.accent }]} />}</View>
      <T weight={value === z ? 'strong' : 'text'}>{name}</T>
    </Pressable>
  );
  return (
    <View role="radiogroup" aria-label="Time zone">
      <Field label="Find a time zone" value={q} onChangeText={setQ} placeholder="Tokyo, Denver, London…" autoCorrect={false} autoCapitalize="none" />
      {row('', 'Where I am')}
      {hits.map((z) => row(z, z.replace(/_/g, ' ')))}
      {want !== '' && !hits.length && <T ink="quiet">No zone called that. Try the nearest big city.</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { borderBottomWidth: 1, paddingVertical: 8, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  stack: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, alignSelf: 'flex-start' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 46, paddingVertical: 4 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 11, height: 11, borderRadius: 6 },
  swatch: { flexDirection: 'row', gap: 6, width: 62, height: 34, borderRadius: 8, borderWidth: 1, paddingLeft: 9, overflow: 'hidden' },
  many: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
