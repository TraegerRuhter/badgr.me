import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { addItems, canStart, isLive, iso, melodyName, ms, notesMode, ownColor, parseTimer, put, rebase, sayClock, sayDuration, sayTimer, startNotes, startOfDay, tidyTitle, uid, viewTimer, words, type Step, type Timer } from '@alarmed/core';
import { copyTimer, drop, runNow } from '../state/do';
import { useNow } from '../state/clock';
import { askMay } from '../state/may';
import { use, useSettings } from '../state/store';
import { act, open, say } from '../state/ui';
import { Chips, Field, IconKey, Key, Segments, Switch } from '../ui/kit';
import { Count, Line, MelodyPicker, NotesBox, Rule } from '../ui/parts';
import { Sheet } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';
import { WhenPicker } from '../ui/When';

const readDigits = (typed: string): number => {
  const d = typed.padStart(6, '0');
  return Number(d.slice(0, 2)) * 3600 + Number(d.slice(2, 4)) * 60 + Number(d.slice(4));
};

/** Like a microwave: digits come in from the right. */
export function DigitPad({ seconds, onChange }: { seconds: number; onChange: (s: number) => void }) {
  const t = useTheme();
  const [keyed, setTyped] = useState<string | null>(null);
  // What was keyed in only counts while it's still what is set: typing a time in the name starts it over.
  const typed = keyed !== null && readDigits(keyed) === seconds ? keyed : null;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const from = `${h || ''}${String(m).padStart(h ? 2 : 1, '0')}${String(seconds % 60).padStart(2, '0')}`.replace(/^0+/, '');
  const digits = (typed ?? from).padStart(6, '0').slice(-6);
  const press = (k: string) => {
    // The first key starts afresh; you're not adding to what was there.
    const next = k === '⌫' ? (typed ?? from).slice(0, -1) : `${typed ?? ''}${k}`.replace(/^0+/, '').slice(0, 6);
    setTyped(next);
    onChange(readDigits(next));
  };
  const lit = (typed ?? from).length;
  const part = (a: number, unit: string) => (
    <View style={styles.unit} key={unit}>
      <T size="huge" weight="digits" style={{ fontSize: t.type.huge * 1.35, lineHeight: t.type.huge * 1.4 }}>
        {[a, a + 1].map((i) => <T key={i} size="huge" weight="digits" color={6 - i <= lit ? t.color.text : t.color.quiet} style={{ fontSize: t.type.huge * 1.35, lineHeight: t.type.huge * 1.4, opacity: 6 - i <= lit ? 1 : 0.45 }}>{digits[i]}</T>)}
      </T>
      <T size="small" ink="quiet">{unit}</T>
    </View>
  );
  return (
    <View style={{ gap: 10 }} role="group" aria-label="How long">
      <View style={styles.shown} aria-label={sayDuration(seconds / 60)} aria-live="polite">{part(0, 'hr')}{part(2, 'min')}{part(4, 'sec')}</View>
      <View style={styles.pads}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '⌫'].map((k) => (
          <View key={k} style={styles.third}><Key label={k === '⌫' ? 'Rub out' : k} onPress={() => press(k)} style={styles.pad}><T size="time" weight="digits">{k}</T></Key></View>
        ))}
      </View>
    </View>
  );
}

export function TimerEditor({ draft: from, base = from, isNew, onClose, under }: { draft: Timer; base?: Timer; isNew: boolean; onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const now = useNow();
  const w = words(s);
  const [x, setX] = useState(from);
  const [text, setText] = useState(from.title);
  const [byHand, setByHand] = useState(!isNew);
  const [part, setPart] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [mode, setMode] = useState(notesMode(from.notes, s));
  /** Typed in the box for the next item, but not added yet. */
  const [loose, setLoose] = useState('');
  const cats = use((d) => d.doc.categories).filter((c) => isLive(c) && c.scope === 'timer');
  const set = (p: Partial<Timer>) => setX((o) => ({ ...o, ...p }));
  const toggle = (p: string) => () => setPart(part === p ? null : p);
  const read = byHand || !s['add.parse'] || x.kind !== 'down' ? null : parseTimer(text);
  const seconds = read?.seconds ?? x.seconds;
  const title = tidyTitle(read ? read.title : text, s);
  /** As it is this minute. It may have been started or stopped since this was opened. */
  const live = use((d) => d.doc.timers.find((y) => y.id === from.id)) ?? x;
  const running = live.run.startedAt !== null && viewTimer(live, now).state !== 'finished';

  const steps = (f: (l: Step[]) => Step[]) => setX((o) => ({ ...o, steps: f(o.steps) }));
  const build = (): Timer => {
    const same = base.kind === x.kind && base.seconds === seconds && base.loops === x.loops && base.handsFree === x.handsFree && base.since === x.since && JSON.stringify(base.steps) === JSON.stringify(x.steps);
    const notes = loose.trim() ? addItems(x.notes, loose) : x.notes;
    // Changing how long it is while it runs would make nonsense of where it's got to, so it goes back to the start.
    return { ...x, title, seconds, notes: mode === 'checklist' && notes.trim() ? startNotes(notes, { ...s, 'add.checklist': 'checklist' }) : notes, run: same || isNew ? x.run : { startedAt: null, bankedMs: 0, addedMs: 0, gate: null, ackAt: null } };
  };
  const final = build();
  const ok = canStart(final);
  const save = () => {
    act(isNew ? `${title || sayTimer(final, s)} added` : `${title || 'Timer'} saved`, (d, n) => put(d, 'timers', rebase(base, final, d.timers.find((y) => y.id === final.id)), n));
    onClose();
  };
  const go = () => {
    runNow(final, base);
    onClose();
    void askMay();
  };
  const leave = () => {
    const changed = !isNew || text.trim() || x.steps.length ? JSON.stringify(final) !== JSON.stringify(base) : false;
    onClose();
    if (changed) say(isNew ? 'Thrown away.' : 'Changes thrown away.', { action: { label: 'Bring it back', run: () => open({ kind: 'timer', isNew, base, draft: final }) } });
  };
  return (
    <Sheet
      title={isNew ? 'New timer' : 'Edit timer'}
      onClose={leave}
      under={under}
      footer={(small) => (
        <>
          <Key label="Save" size={small ? 'body' : 'head'} disabled={!ok} onPress={save} style={small ? undefined : styles.foot} testID="save" />
          {!running && <Key label="Start" icon="play" tone="accent" size={small ? 'body' : 'head'} weight="heavy" disabled={!ok} onPress={go} style={small ? undefined : [styles.foot, { flex: 2 }]} testID="start" />}
        </>
      )}
    >
      <Field big label="Name" value={text} onChangeText={setText} placeholder={x.kind === 'down' && s['add.parse'] ? 'Pasta 9 min' : 'Name it, or don’t'} maxLength={2000} autoCapitalize={s['add.caps'] ? 'sentences' : 'none'} />
      {read && <T size="small" ink="quiet">Got it: {sayDuration(read.seconds / 60)}</T>}
      <View style={{ gap: 14, marginTop: 8 }}>
        <Segments label="Kind of timer" value={x.kind} onChange={(kind) => set({ kind, steps: kind === 'queue' && !x.steps.length ? [{ id: uid(), title: '', seconds: 60 }] : x.steps })} options={[{ value: 'down', label: 'Count down' }, { value: 'queue', label: w.queue }, { value: 'up', label: 'Count up' }]} />

        {x.kind === 'down' && <DigitPad seconds={seconds} onChange={(n) => { setByHand(true); if (read) setText(read.title); set({ seconds: n }); }} />}

        {x.kind === 'up' && (
          <>
            <Line label="Start from a date" help="Days since you quit, moved in, last watered it."><Switch label="Start from a date" value={x.since !== null} onChange={(on) => set({ since: on ? iso(startOfDay(now)) : null })} /></Line>
            {x.since !== null && <WhenPicker past at={ms(x.since)} onChange={(at) => set({ since: iso(Math.min(at, Date.now())) })} />}
          </>
        )}

        {x.kind === 'queue' && (
          <View>
            {x.steps.map((q, i) => (
              <View key={q.id} style={{ borderBottomWidth: 1, borderBottomColor: t.color.line, paddingVertical: 4 }}>
                <View style={styles.step}>
                  <T weight="digits" size="head" ink="quiet" style={{ width: 22 }}>{i + 1}</T>
                  <Field label={`Step ${i + 1} name`} value={q.title} placeholder={`Step ${i + 1}`} onChangeText={(title2) => steps((l) => l.map((y) => (y.id === q.id ? { ...y, title: title2 } : y)))} style={styles.stepName} />
                  <Key label={sayClock(q.seconds * 1000)} say={`Step ${i + 1} lasts ${sayDuration(q.seconds / 60)}. Change it`} expanded={step === q.id} onPress={() => setStep(step === q.id ? null : q.id)}><T weight="digits" size="head">{sayClock(q.seconds * 1000)}</T></Key>
                </View>
                {step === q.id && (
                  <View style={{ gap: 8, paddingVertical: 8 }}>
                    <DigitPad seconds={q.seconds} onChange={(n) => steps((l) => l.map((y) => (y.id === q.id ? { ...y, seconds: n } : y)))} />
                    <View style={styles.step}>
                      <Key label="Up" icon="up" size="small" disabled={i === 0} onPress={() => steps((l) => swap(l, i, i - 1))} style={{ flex: 1 }} />
                      <Key label="Down" icon="chevron" size="small" disabled={i === x.steps.length - 1} onPress={() => steps((l) => swap(l, i, i + 1))} style={{ flex: 1 }} />
                      <Key label="Copy" icon="copy" size="small" onPress={() => steps((l) => [...l.slice(0, i + 1), { ...q, id: uid() }, ...l.slice(i + 1)])} style={{ flex: 1 }} />
                      <IconKey icon="trash" label={`Remove step ${i + 1}`} color={t.color.late} onPress={() => steps((l) => l.filter((y) => y.id !== q.id))} />
                    </View>
                  </View>
                )}
              </View>
            ))}
            <Key label="Add a step" icon="plus" tone="ghost" onPress={() => { const id = uid(); steps((l) => [...l, { id, title: '', seconds: l[l.length - 1]?.seconds ?? 60 }]); setStep(id); }} style={{ marginTop: 10 }} />
            <Line label="Roll into the next step" help="Off: it waits for you between steps."><Switch label="Roll into the next step" value={x.handsFree} onChange={(handsFree) => set({ handsFree })} /></Line>
          </View>
        )}
        {x.kind !== 'up' && <Line label="Rounds"><Count label="Rounds" value={x.loops} onChange={(loops) => set({ loops })} say={(n) => (n === 1 ? 'Once' : `${n} times`)} /></Line>}
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: t.color.line, marginTop: 12 }}>
        {x.kind !== 'up' && (
          <Rule label={w.sound} value={x.melody === null ? `Same as Settings: ${melodyName(s['timers.melody'])}` : melodyName(x.melody)} open={part === 'sound'} onToggle={toggle('sound')}>
            <MelodyPicker label={w.sound} value={x.melody} fallback={s['timers.melody']} silent onChange={(melody) => set({ melody })} />
          </Rule>
        )}
        <Rule label="Category" value={cats.find((c) => c.id === x.categoryId)?.name ?? 'None'} open={part === 'category'} onToggle={toggle('category')}>
          <Chips label="Category" value={x.categoryId ?? ''} onChange={(id) => set({ categoryId: id || null })} options={[{ value: '', label: 'None' }, ...cats.map((c) => ({ value: c.id, label: c.name, color: ownColor(c.color, t) }))]} />
          <Key label="Edit categories" icon="pencil" tone="plain" size="small" onPress={() => open({ kind: 'categories' })} style={{ alignSelf: 'flex-start', marginLeft: -12 }} />
        </Rule>
        <Rule label="Notes" value={x.notes.trim() ? x.notes.replace(/- \[[ x]\] /g, '').split('\n').filter(Boolean).join(', ') : 'None'} open={part === 'notes'} onToggle={toggle('notes')}>
          <NotesBox value={x.notes} onChange={(notes) => set({ notes })} mode={mode} onMode={setMode} onLoose={setLoose} />
        </Rule>
      </View>
      {!isNew && (
        <View style={[styles.step, { marginTop: 18 }]}>
          <Key label="Copy" icon="copy" onPress={() => { onClose(); copyTimer(final); }} style={{ flex: 1 }} />
          <Key label="Delete" icon="trash" tone="late" onPress={() => { drop('timers', [x.id]); onClose(); }} style={{ flex: 1, backgroundColor: t.color.key }} />
        </View>
      )}
    </Sheet>
  );
}
function swap<V>(l: V[], a: number, b: number): V[] {
  const out = [...l];
  [out[a], out[b]] = [out[b], out[a]];
  return out;
}

const styles = StyleSheet.create({
  foot: { flex: 1, minHeight: 52 },
  shown: { flexDirection: 'row', justifyContent: 'center', gap: 14 },
  unit: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  pads: { flexDirection: 'row', flexWrap: 'wrap', margin: -3 },
  third: { width: `${100 / 3}%`, padding: 3 },
  pad: { minHeight: 50 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepName: { flex: 1, backgroundColor: 'transparent', paddingHorizontal: 4 },
});
