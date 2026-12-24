/**
 * Timers. Where a timer is gets worked out from how long it has been running and nothing else, so
 * it can't drift while the app is asleep and nothing has to be watching when a step ends.
 */
import type { Run, Step, Timer } from "./model";
import { EMPTY_RUN } from "./model";
import { ms } from "./time";

export const isRunning = (t: Timer): boolean => t.run.startedAt !== null;

const stepMs = (s: Step): number => Math.max(0, s.seconds) * 1000;
const loops = (t: Timer): number => Math.max(1, Math.floor(t.loops) || 1);

/** One pass through, before loops and added time. */
export function passMs(t: Timer): number {
  return t.kind === "queue" ? t.steps.reduce((sum, s) => sum + stepMs(s), 0) : Math.max(0, t.seconds) * 1000;
}

/** Start to finish. Infinite for count-ups. */
export function totalMs(t: Timer): number {
  return t.kind === "up" ? Infinity : passMs(t) * loops(t) + t.run.addedMs;
}

/** Steps in one pass. A plain countdown is a queue of one. */
const width = (t: Timer): number => (t.kind === "queue" ? t.steps.length : 1);

const sums = new WeakMap<readonly Step[], number[]>();
/** Where each step ends within a pass. Kept, because a long workout asks for it hundreds of times a second. */
function endsOf(steps: readonly Step[]): number[] {
  let ends = sums.get(steps);
  if (!ends) {
    let n = 0;
    ends = steps.map((s) => (n += stepMs(s)));
    sums.set(steps, ends);
  }
  return ends;
}

/** End of a step, counting every loop's steps in one line. */
function stepEnd(t: Timer, flat: number): number {
  const n = width(t);
  if (!n) return 0;
  const inPass = t.kind === "queue" ? endsOf(t.steps)[flat % n] : passMs(t);
  let added = 0;
  let placed = 0;
  for (const [step, ms] of t.run.adds ?? []) {
    placed += ms;
    if (step <= flat) added += ms;
  }
  if (flat >= n * loops(t) - 1) added += t.run.addedMs - placed;
  return Math.floor(flat / n) * passMs(t) + inPass + added;
}
/** The step it's on, counting every loop's steps in one line. */
function flatAt(t: Timer, spent: number): number {
  const last = width(t) * loops(t) - 1;
  let flat = 0;
  while (flat < last && spent >= stepEnd(t, flat) && !(t.run.gate !== null && flat >= t.run.gate)) flat++;
  return flat;
}

export function elapsedMs(t: Timer, now: number): number {
  const live = t.run.startedAt === null ? 0 : Math.max(0, now - t.run.startedAt);
  const raw = t.run.bankedMs + live;
  if (t.kind === "up") return raw;
  const limit = t.kind === "queue" && t.run.gate !== null ? Math.min(totalMs(t), stepEnd(t, t.run.gate)) : totalMs(t);
  return Math.min(raw, limit);
}

export interface TimerView {
  state: "ready" | "running" | "paused" | "waiting" | "finished";
  /** The number on the row: time left, or time since. */
  shownMs: number;
  leftMs: number;
  /** 0 to 1 across the whole thing. */
  progress: number;
  /** Which step of the pass, and which pass. */
  step: number;
  loop: number;
  loops: number;
  finishAt: number | null;
}

export function viewTimer(t: Timer, now: number): TimerView {
  const spent = elapsedMs(t, now);
  const running = t.run.startedAt !== null;
  if (t.kind === "up") {
    return { state: running ? "running" : spent > 0 ? "paused" : "ready", shownMs: spent, leftMs: 0, progress: 0, step: 0, loop: 0, loops: 1, finishAt: null };
  }
  const total = totalMs(t);
  const left = Math.max(0, total - spent);
  const finished = total > 0 && spent >= total;
  let step = 0;
  let loop = 0;
  let shown = left;
  let waiting = false;
  if (width(t)) {
    const flat = flatAt(t, spent);
    step = flat % width(t);
    loop = Math.floor(flat / width(t));
    shown = Math.max(0, stepEnd(t, flat) - spent);
    waiting = t.kind === "queue" && !finished && running && t.run.gate !== null && shown === 0;
  }
  return {
    state: finished ? "finished" : waiting ? "waiting" : running ? "running" : spent > 0 ? "paused" : "ready",
    shownMs: finished ? 0 : shown,
    leftMs: left,
    progress: total > 0 ? Math.min(1, spent / total) : 0,
    step,
    loop,
    loops: loops(t),
    finishAt: running && !finished && t.run.gate === null ? now + left : null,
  };
}

const withRun = (t: Timer, run: Partial<Run>): Timer => ({ ...t, run: { ...t.run, ...run } });

export const canStart = (t: Timer): boolean => t.kind === "up" || totalMs({ ...t, run: EMPTY_RUN }) > 0;

export function start(t: Timer, now: number): Timer {
  if (t.run.startedAt !== null && viewTimer(t, now).state !== "finished") return t;
  if (!canStart(t)) return t;
  if (t.kind === "up") {
    // First start counts from the date you gave it; after a pause it carries on.
    const since = ms(t.since);
    const banked = t.run.bankedMs > 0 ? t.run.bankedMs : since === null ? 0 : Math.max(0, now - since);
    return withRun(t, { startedAt: now, bankedMs: banked, ackAt: null });
  }
  const again = viewTimer(t, now).state === "finished";
  const base = again ? EMPTY_RUN : t.run;
  const gate = t.kind === "queue" && !t.handsFree ? (base.gate ?? 0) : null;
  return { ...t, run: { ...base, startedAt: now, gate, ackAt: null } };
}

export function pause(t: Timer, now: number): Timer {
  return t.run.startedAt === null ? t : withRun(t, { startedAt: null, bankedMs: elapsedMs(t, now) });
}

/** Back to what you set, including any minutes added on the fly. */
export function reset(t: Timer, now: number): Timer {
  return { ...t, run: { ...EMPTY_RUN }, since: t.kind === "up" ? new Date(now).toISOString() : t.since };
}

/** The + button. Before it starts, this changes the timer; once it's going, only this run, and the step you're on. */
export function addTime(t: Timer, addMs: number, now: number): Timer {
  if (t.kind === "up") return t;
  const v = viewTimer(t, now);
  if (v.state === "ready" && t.kind === "down") {
    return { ...t, seconds: Math.max(1, t.seconds + Math.round(addMs / 1000)) };
  }
  if (v.state === "finished") {
    // A bit longer: carries on from the end instead of starting over.
    const spent = totalMs(t);
    return { ...t, run: { ...t.run, addedMs: t.run.addedMs + addMs, bankedMs: spent, startedAt: now, ackAt: null } };
  }
  if (!width(t)) return t;
  const spent = elapsedMs(t, now);
  const flat = flatAt(t, spent);
  // Taking off more than is left ends the step now. It can't end before it began.
  const add = Math.max(spent - stepEnd(t, flat), addMs);
  const before = t.run.adds ?? [];
  const lastOne = before[before.length - 1];
  const adds = lastOne?.[0] === flat ? [...before.slice(0, -1), [flat, lastOne[1] + add] as const] : [...before, [flat, add] as const];
  // Counted from here: a step that was over and waiting for you has only the new minute left, not one that's already gone by.
  return withRun(t, { addedMs: t.run.addedMs + add, adds, bankedMs: spent, startedAt: t.run.startedAt === null ? null : now });
}

/** On to the next step now, whether or not this one is over. */
export function skip(t: Timer, now: number): Timer {
  if (t.kind !== "queue" || !t.steps.length) return t;
  const v = viewTimer(t, now);
  if (v.state === "finished") return t;
  const flat = v.loop * t.steps.length + v.step;
  const end = stepEnd(t, flat);
  const running = t.run.startedAt !== null;
  return withRun(t, { bankedMs: end, startedAt: running ? now : null, gate: t.run.gate === null ? null : flat + 1 });
}

/** Stops a finished timer from nagging. */
export function acknowledge(t: Timer, now: number): Timer {
  return withRun(t, { ackAt: now });
}

export interface TimerEvent {
  at: number;
  kind: "finish" | "step";
  /** The step that starts now, or that is waiting to. */
  step: number;
  loop: number;
}

/** Everything a running timer will do, from its start to its end. */
export function timerEvents(t: Timer): TimerEvent[] {
  const { startedAt, bankedMs, gate } = t.run;
  if (startedAt === null || t.kind === "up") return [];
  const when = (spent: number) => startedAt + Math.max(0, spent - bankedMs);
  const total = totalMs(t);
  if (total <= 0) return [];
  const out: TimerEvent[] = [];
  if (t.kind === "queue") {
    const n = t.steps.length;
    const count = n * loops(t);
    const stop = gate === null ? count - 1 : Math.min(gate + 1, count - 1);
    for (let flat = 0; flat < stop; flat++) {
      const end = stepEnd(t, flat);
      if (end >= bankedMs && (end > bankedMs || gate === flat)) {
        out.push({ at: when(end), kind: "step", step: (flat + 1) % n, loop: Math.floor((flat + 1) / n) });
      }
    }
    if (gate !== null && gate < count - 1) return out;
  } else {
    for (let k = 1; k < loops(t); k++) {
      const end = stepEnd(t, k - 1);
      if (end > bankedMs) out.push({ at: when(end), kind: "step", step: 0, loop: k });
    }
  }
  out.push({ at: when(total), kind: "finish", step: 0, loop: loops(t) - 1 });
  return out;
}
