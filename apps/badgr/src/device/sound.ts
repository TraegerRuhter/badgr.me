/** Sound while the app is open. When it isn't, the phone plays the notification's own. */
import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { NO_MELODY, type SoundPlan } from '@alarmed/core';
import { SOUNDS } from './sounds';

let now: { player: AudioPlayer; fade: ReturnType<typeof setInterval> | null; id: number } | null = null;
let ticker: AudioPlayer | null = null;
let turn = 0;
let ready: Promise<void> | null = null;

/** An alarm has to be heard with the ringer off, and shouldn't kill someone's music for good. */
const prepare = () => (ready ??= setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {
  ready = null;
}));

export const canHear = (): boolean => true;
export const wakeSound = async (): Promise<boolean> => true;

export async function play(id: string, plan: SoundPlan): Promise<boolean> {
  stop();
  if (id === NO_MELODY || !SOUNDS[id] || plan.volume <= 0) return false;
  const mine = ++turn;
  await prepare();
  if (mine !== turn) return false;
  try {
    const player = createAudioPlayer(SOUNDS[id]);
    player.volume = plan.fadeMs ? 0 : plan.volume;
    player.loop = plan.loops === 0;
    if (plan.rate !== 1) {
      player.shouldCorrectPitch = false;
      player.setPlaybackRate(plan.rate);
    }
    let left = plan.loops;
    player.addListener('playbackStatusUpdate', (st) => {
      if (!st.didJustFinish || now?.id !== mine || plan.loops === 0) return;
      if (--left > 0) player.seekTo(0).then(() => now?.id === mine && player.play()).catch(() => {});
      else stop();
    });
    let fade: ReturnType<typeof setInterval> | null = null;
    if (plan.fadeMs) {
      const from = Date.now();
      fade = setInterval(() => {
        const k = Math.min(1, (Date.now() - from) / plan.fadeMs);
        player.volume = plan.volume * k;
        if (k === 1 && fade) clearInterval(fade);
      }, 100);
    }
    now = { player, fade, id: mine };
    player.play();
    return true;
  } catch {
    return false;
  }
}

export function stop(): void {
  turn++;
  if (!now) return;
  const { player, fade } = now;
  now = null;
  if (fade) clearInterval(fade);
  player.pause();
  player.remove();
}

export async function tick(volume: number): Promise<void> {
  if (now || volume <= 0) return;
  await prepare();
  ticker ??= createAudioPlayer(SOUNDS.tick);
  ticker.volume = volume;
  await ticker.seekTo(0).catch(() => {});
  ticker.play();
}
export const isPlaying = (): boolean => now !== null;
