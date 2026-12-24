/** Keeps your devices agreeing. What leaves here is sealed first; the server only ever holds a locked box. */
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { createCoalescedRunner, homeServer, syncRules } from '@alarmed/core';
import { SyncHttpError, exportDoc, httpBlobStore, importDoc, syncDoc, type DocSyncContext } from '@alarmed/portable-sync';
import { dearmor } from '@alarmed/crypto';
import { pageUrl } from '../device/page';
import { adoptRecord, breathe, changePassphrase, createVaultHere, forgetVault, joinVault, loadVault, random, recoverVault, recoveryCode, seqStore, type DeviceVault } from '../device/vault';
import { claim } from '../device/tabs';
import { kv } from '../device/disk';
import { absorb, get, subscribe } from './store';

export interface SyncState {
  /** null = still looking. */
  vault: boolean | null;
  busy: boolean;
  lastAt: number | null;
  trouble: string | null;
}
const LAST = 'badgr.synced';
/** The passphrase changed here and the server doesn't know yet. Survives a restart. */
const ROTATED = 'badgr.rotated';
let state: SyncState = { vault: null, busy: false, lastAt: Number(kv.get(LAST)) || null, trouble: null };
const listeners = new Set<() => void>();
const set = (p: Partial<SyncState>) => {
  state = { ...state, ...p };
  listeners.forEach((f) => f());
};
export const useSync = (): SyncState =>
  useSyncExternalStore((f) => {
    listeners.add(f);
    return () => listeners.delete(f);
  }, () => state, () => state);

let vault: DeviceVault | null = null;
/** Changes that arrived from elsewhere must not be sent straight back out as news. */
let quiet = false;
const context = (v: DeviceVault): DocSyncContext => ({
  record: v.record,
  aead: v.aead,
  seq: seqStore,
  random,
  read: () => get().doc,
  merge: (d) => {
    quiet = true;
    absorb(d, 'device');
    quiet = false;
  },
  withSettings: syncRules(get().s).withSettings,
  rotated: () => kv.get(ROTATED) === '1',
  settled: () => kv.del(ROTATED),
  adopt: async (record) => {
    vault = (await adoptRecord(record)) ?? vault;
  },
});

const plain = (e: unknown): string => (e instanceof SyncHttpError && e.status === 404 ? 'That address answered, but it isn’t a badgr.me server.' : e instanceof Error ? e.message : 'Something went wrong.');

const run = createCoalescedRunner(async () => {
  const { s } = get();
  const home = homeServer(s, pageUrl());
  if (!vault || !home || !syncRules(s).on) return;
  set({ busy: true });
  try {
    await syncDoc(context(vault), httpBlobStore(home.url, vault.record.vaultId, s['sync.key']));
    kv.set(LAST, String(Date.now()));
    set({ busy: false, lastAt: Date.now(), trouble: null });
  } catch (e) {
    set({ busy: false, trouble: plain(e) });
  }
});
/** False when another tab is at it this very second. */
export async function syncNow(): Promise<boolean> {
  const mine = await claim('sync', 1_000);
  if (mine) await run();
  return mine;
}

let soon: ReturnType<typeof setTimeout> | null = null;
/** A change made while another tab was busy sending may not have been in what it sent. So ask again. */
function sendSoon(wait: number): void {
  if (soon) clearTimeout(soon);
  soon = setTimeout(send, wait);
}
function send(): void {
  if (soon) clearTimeout(soon);
  soon = null;
  void syncNow().then((went) => went || sendSoon(1_500));
}
let every: ReturnType<typeof setInterval> | null = null;
let everyMs = 0;
function pace(): void {
  const { on, everyMs: ms } = syncRules(get().s);
  const want = on && vault ? ms : 0;
  if (want === everyMs) return;
  everyMs = want;
  if (every) clearInterval(every);
  every = want ? setInterval(() => void syncNow(), want) : null;
}

export async function startSync(): Promise<void> {
  let last = get().doc;
  subscribe(() => {
    pace();
    const { doc } = get();
    if (doc === last) return;
    last = doc;
    if (quiet || !vault) return;
    sendSoon(2_500);
  });
  AppState.addEventListener('change', (to) => {
    // Put away right after a change: send it now, there may be no later.
    if (to === 'active' || soon) send();
  });
  // Back in reach. A phone app hears that by being opened; a page can stand open through it.
  (globalThis as { addEventListener?: (what: string, f: () => void) => void }).addEventListener?.('online', send);
  try {
    vault = await loadVault();
  } catch {
    vault = null;
  }
  set({ vault: vault !== null });
  pace();
  if (vault) void syncNow();
}

async function unlock(make: () => Promise<DeviceVault>): Promise<void> {
  set({ busy: true, trouble: null });
  await breathe();
  try {
    vault = await make();
    set({ vault: true, busy: false });
    pace();
  } catch (e) {
    set({ busy: false });
    throw new Error(plain(e));
  }
}
export async function makeVault(passphrase: string): Promise<string> {
  await unlock(() => createVaultHere(passphrase));
  const code = await recoveryCode(passphrase);
  void syncNow();
  return code;
}
/** `sealed` is a file from the other device, or the box from the server. */
export async function join(sealed: Uint8Array | string, secret: { passphrase: string } | { code: string }): Promise<void> {
  const blob = typeof sealed === 'string' ? dearmor(sealed) : sealed;
  await unlock(() => ('code' in secret ? recoverVault(secret.code, blob) : joinVault(secret.passphrase, blob)));
  if (typeof sealed === 'string' && vault) await importDoc(context(vault), sealed);
  void syncNow();
}
export async function boxFromServer(id: string): Promise<Uint8Array> {
  const { s } = get();
  const home = homeServer(s, pageUrl());
  if (!home) throw new Error('No server set.');
  const r = await fetch(`${home.url}/${id}/current`, { headers: home.headers, cache: 'no-store', signal: AbortSignal.timeout(30_000) }).catch(() => {
    throw new Error('Couldn’t reach the server.');
  });
  if (!r.ok) throw new Error(`The server answered ${r.status}.`);
  return new Uint8Array(await r.arrayBuffer());
}
export async function sealedFile(): Promise<string> {
  if (!vault) throw new Error('No vault on this device.');
  return (await exportDoc(context(vault))).text;
}
export async function takeSealed(text: string): Promise<void> {
  if (!vault) throw new Error('No vault on this device.');
  try {
    await importDoc(context(vault), text);
  } catch (e) {
    throw new Error(plain(e));
  }
}
export async function newPassphrase(now: string, next: string): Promise<void> {
  await unlock(() => changePassphrase(now, next));
  kv.set(ROTATED, '1');
  // The box on the server still opens with the old one until it's written again.
  if (vault) await run();
}
export async function showCode(passphrase: string): Promise<string> {
  await breathe();
  return recoveryCode(passphrase);
}
export async function leaveVault(): Promise<void> {
  await forgetVault();
  vault = null;
  kv.del(LAST);
  kv.del(ROTATED);
  set({ vault: false, lastAt: null, trouble: null });
  pace();
}
