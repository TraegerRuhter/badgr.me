/** Places in the browser: only while a page is open, which Settings and Check-up both say. */
import type { Place, Settings } from '@alarmed/core';

export interface Here {
  lat: number;
  lng: number;
  accuracy: number;
}
export type WherePermission = 'always' | 'open' | 'ask' | 'no' | 'never';

let hear: ((here: Here) => void) | null = null;
let watch: number | null = null;
let last: Here | null = null;

export const onRegion = (_f: (placeId: string, inside: boolean) => void): void => {};
export function onPosition(f: (here: Here) => void): void {
  hear = f;
}
/** Where it last saw you, for as long as it's looking. Someone who stands still isn't reported again. */
export const stillHere = (): Here | null => (watch === null ? null : last);
const read = (p: GeolocationPosition): Here => ({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });

export async function wherePermission(): Promise<WherePermission> {
  if (!navigator.geolocation) return 'never';
  try {
    const p = await navigator.permissions.query({ name: 'geolocation' });
    return p.state === 'granted' ? 'open' : p.state === 'denied' ? 'no' : 'ask';
  } catch {
    return last ? 'open' : 'ask';
  }
}
export async function askWhere(): Promise<WherePermission> {
  return (await whereAmI()) ? 'open' : wherePermission();
}
export async function watchRegions(places: Place[], _s: Settings): Promise<void> {
  // Never the thing that pops the question: that waits until someone asks for a place.
  const go = places.length > 0 && (await wherePermission()) === 'open';
  if (go && watch === null) {
    watch = navigator.geolocation.watchPosition((p) => {
      last = read(p);
      hear?.(last);
    }, () => {}, { enableHighAccuracy: true, maximumAge: 15_000, timeout: 60_000 });
  } else if (!go && watch !== null) {
    navigator.geolocation.clearWatch(watch);
    watch = null;
  } else if (go && last) hear?.(last);
}
export function whereAmI(): Promise<Here | null> {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition((p) => ok((last = read(p))), () => ok(null), { enableHighAccuracy: true, timeout: 12_000, maximumAge: 10_000 });
  });
}

export interface Found {
  name: string;
  address: string;
  lat: number;
  lng: number;
}
const OSM = 'https://nominatim.openstreetmap.org';
/** OpenStreetMap's search. Asked only when someone presses Search: their rules, and good manners. */
export async function searchPlaces(query: string): Promise<Found[]> {
  const r = await fetch(`${OSM}/search?format=jsonv2&limit=5&q=${encodeURIComponent(query)}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`Search said ${r.status}`);
  const rows = (await r.json()) as { display_name: string; name?: string; lat: string; lon: string }[];
  return rows.map((x) => ({ name: x.name || x.display_name.split(',')[0], address: x.display_name, lat: Number(x.lat), lng: Number(x.lon) }));
}
export async function nameOf(lat: number, lng: number): Promise<string | null> {
  try {
    const r = await fetch(`${OSM}/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, { signal: AbortSignal.timeout(10_000) });
    return r.ok ? (((await r.json()) as { display_name?: string }).display_name ?? null) : null;
  } catch {
    return null;
  }
}
