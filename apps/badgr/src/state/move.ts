/** Hands everything to another device, once, by a code. Nothing is left behind and nothing is kept in step: that's Sync. */
import { homeServer, isLive, shareable, type Doc } from '@alarmed/core';
import { newCode, openParcel, packParcel, readCode, sayCode } from '@alarmed/portable-sync';
import { pageUrl } from '../device/page';
import { breathe, random } from '../device/vault';
import { backUp } from './backups';
import { absorb, get } from './store';

export const canMove = (): boolean => homeServer(get().s, pageUrl()) !== null;

async function ask(shelf: string, init: RequestInit = {}): Promise<Response> {
  const home = homeServer(get().s, pageUrl());
  if (!home) throw new Error('No home server set.');
  let r: Response;
  try {
    r = await fetch(`${home.url}/move/${shelf}`, { ...init, headers: home.headers, cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error('Couldn’t reach the home server. Are you at home, or on Tailscale?');
  }
  if (r.status === 401) throw new Error('The home server turned us away. Check its password in Settings.');
  return r;
}

export async function sendOff(): Promise<string> {
  await breathe();
  const doc = shareable(get().doc, true);
  // Another parcel may be sitting on that shelf. There are a thousand.
  for (let i = 0; i < 5; i++) {
    const code = await newCode(random);
    const r = await ask(code.shelf, { method: 'PUT', body: new Uint8Array(await packParcel(doc, code, random)) });
    if (r.ok) return sayCode(code);
    if (r.status === 413) throw new Error('That’s too much to send this way. Use Backups, then Save a file.');
    if (r.status !== 409) throw new Error(`The home server answered ${r.status}.`);
  }
  throw new Error('The home server is busy with other moves. Try again in a bit.');
}
/** It leaves the shelf when the other device has it. */
export async function isGone(code: string): Promise<boolean> {
  const c = readCode(code);
  return c !== null && (await ask(c.shelf, { method: 'HEAD' })).status === 404;
}
export async function cancelMove(code: string): Promise<void> {
  const c = readCode(code);
  if (c) await ask(c.shelf, { method: 'DELETE' });
}

const live = (d: Doc) => ({ reminders: d.reminders.filter(isLive).length, timers: d.timers.filter(isLive).length });
export async function bringOver(text: string): Promise<{ reminders: number; timers: number }> {
  const code = readCode(text);
  if (!code) throw new Error('A code is ten letters and numbers, like K7-4F9P-2MXT.');
  const r = await ask(code.shelf);
  if (r.status === 404) throw new Error('Nothing is waiting under that code. They last an hour. Check the first two letters, or make a new one.');
  if (!r.ok) throw new Error(`The home server answered ${r.status}.`);
  await breathe();
  const theirs = await openParcel(new Uint8Array(await r.arrayBuffer()), code, Date.now());
  const mine = live(get().doc);
  if (mine.reminders || mine.timers) await backUp(false);
  absorb(theirs, 'device');
  await ask(code.shelf, { method: 'DELETE' }).catch(() => {});
  return live(theirs);
}
