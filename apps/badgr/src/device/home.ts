import { homeServer, type Settings } from '@alarmed/core';
import { pageUrl } from './page';

export interface Hello {
  badgr: number;
  push: string | null;
  vaults: { id: string; at: number; bytes: number }[];
}
/** Who's there? Null when nobody answers, or it isn't one of ours. */
export async function hello(s: Settings): Promise<Hello | null> {
  const home = homeServer(s, pageUrl());
  if (!home) return null;
  try {
    const r = await fetch(`${home.url}/hello`, { headers: home.headers, signal: AbortSignal.timeout(8_000), cache: 'no-store' });
    if (!r.ok) return null;
    const v = (await r.json()) as Partial<Hello>;
    return v.badgr ? { badgr: v.badgr, push: v.push ?? null, vaults: Array.isArray(v.vaults) ? v.vaults : [] } : null;
  } catch {
    return null;
  }
}
