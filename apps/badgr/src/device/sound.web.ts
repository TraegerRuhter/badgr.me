/** Sound in the page. One melody at a time; a new one replaces the last. */
import { NO_MELODY, type SoundPlan } from '@alarmed/core';
import { SOUNDS } from './sounds';
import { Asset } from 'expo-asset';

let ctx: AudioContext | null = null;
const loaded = new Map<string, Promise<AudioBuffer>>();
let now: { src: AudioBufferSourceNode; gain: GainNode; id: number } | null = null;
let turn = 0;

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    return ctx;
  } catch {
    return null;
  }
}
function load(a: AudioContext, id: string): Promise<AudioBuffer> {
  let p = loaded.get(id);
  if (!p) {
    p = fetch(Asset.fromModule(SOUNDS[id]).uri).then((r) => {
      if (!r.ok) throw new Error(`sound ${r.status}`);
      return r.arrayBuffer();
    }).then((b) => a.decodeAudioData(b));
    // A failed fetch must not make the sound silent for good.
    p.catch(() => loaded.delete(id));
    loaded.set(id, p);
  }
  return p;
}

/** Browsers stay silent until the page has been touched. True once it can be heard. */
export const canHear = (): boolean => ctx?.state === 'running';
export async function wakeSound(): Promise<boolean> {
  const a = audio();
  if (a && a.state !== 'running') await Promise.race([a.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 300))]);
  return canHear();
}
addEventListener('pointerdown', () => void wakeSound(), { capture: true, passive: true });
addEventListener('keydown', () => void wakeSound(), { capture: true });

export async function play(id: string, plan: SoundPlan): Promise<boolean> {
  stop();
  if (id === NO_MELODY || !SOUNDS[id] || plan.volume <= 0) return false;
  const mine = ++turn;
  const a = audio();
  if (!a) return false;
  try {
    await wakeSound();
    const buffer = await load(a, id);
    if (mine !== turn || a.state !== 'running') return false;
    const src = a.createBufferSource();
    const gain = a.createGain();
    src.buffer = buffer;
    src.playbackRate.value = plan.rate;
    src.loop = plan.loops !== 1;
    const t = a.currentTime;
    gain.gain.setValueAtTime(plan.fadeMs ? 0.0001 : plan.volume, t);
    if (plan.fadeMs) gain.gain.linearRampToValueAtTime(plan.volume, t + plan.fadeMs / 1000);
    src.connect(gain).connect(a.destination);
    src.start();
    if (plan.loops > 1) src.stop(t + (buffer.duration * plan.loops) / plan.rate);
    now = { src, gain, id: mine };
    src.onended = () => {
      if (now?.id === mine) now = null;
    };
    return true;
  } catch {
    return false;
  }
}

export function stop(): void {
  turn++;
  if (!now || !ctx) return;
  const { src, gain } = now;
  now = null;
  // A cut wave clicks. Forty milliseconds is enough to hide it.
  gain.gain.cancelScheduledValues(ctx.currentTime);
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
  try {
    src.stop(ctx.currentTime + 0.05);
  } catch {
    /* already over */
  }
}

/** The clock tick. Never interrupts a melody. */
export async function tick(volume: number): Promise<void> {
  const a = audio();
  if (!a || a.state !== 'running' || now || volume <= 0) return;
  const buffer = await load(a, 'tick').catch(() => null);
  if (!buffer) return;
  const src = a.createBufferSource();
  const gain = a.createGain();
  gain.gain.value = volume;
  src.buffer = buffer;
  src.connect(gain).connect(a.destination);
  src.start();
}
export const isPlaying = (): boolean => now !== null;
