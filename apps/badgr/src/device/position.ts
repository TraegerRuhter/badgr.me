/** Places on the phone: iOS watches the circles by itself, even with badgr.me closed. */
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import type { Place, Settings } from '@alarmed/core';
import { kv } from './disk';

export interface Here {
  lat: number;
  lng: number;
  accuracy: number;
}
export type WherePermission = 'always' | 'open' | 'ask' | 'no' | 'never';

const TASK = 'badgr-places';
const WATCHED = 'badgr.watched';
let tell: ((placeId: string, inside: boolean) => void) | null = null;
const early: [string, boolean][] = [];

// Has to be here, not in a component: iOS may start badgr.me just to deliver this.
TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(TASK, async ({ data, error }) => {
  const id = data?.region?.identifier;
  if (error || !id) return;
  const inside = data.eventType === Location.GeofencingEventType.Enter;
  if (tell) tell(id, inside);
  else early.push([id, inside]);
  // Long enough for the notification to be handed over before iOS puts us back to sleep.
  await new Promise((ok) => setTimeout(ok, 1_500));
});

export function onRegion(f: (placeId: string, inside: boolean) => void): void {
  tell = f;
  early.splice(0).forEach(([id, inside]) => f(id, inside));
}
let hear: ((here: Here) => void) | null = null;
let watch: Location.LocationSubscription | null = null;
let last: Here | null = null;
export function onPosition(f: (here: Here) => void): void {
  hear = f;
}
/** Allowed only while badgr.me is open: iOS won't watch the circles then, so we look for ourselves for as long as it is. */
async function watchWhileOpen(on: boolean): Promise<void> {
  if (!on) {
    watch?.remove();
    watch = null;
    last = null;
  } else watch ??= await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 15 }, (p) => {
    last = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? 100 };
    hear?.(last);
  });
}
/** Where it last saw you, for as long as it's looking. Someone who stands still isn't reported again. */
export const stillHere = (): Here | null => last;

export async function wherePermission(): Promise<WherePermission> {
  const back = await Location.getBackgroundPermissionsAsync();
  if (back.granted) return 'always';
  const front = await Location.getForegroundPermissionsAsync();
  return front.granted ? 'open' : front.canAskAgain ? 'ask' : 'no';
}
/** Two questions, because iOS insists: first while open, then always. */
export async function askWhere(): Promise<WherePermission> {
  const front = await Location.requestForegroundPermissionsAsync();
  if (front.granted) await Location.requestBackgroundPermissionsAsync().catch(() => null);
  return wherePermission();
}

let queue: Promise<void> = Promise.resolve();
export function watchRegions(places: Place[], _s: Settings): Promise<void> {
  queue = queue.then(async () => {
    const running = await Location.hasStartedGeofencingAsync(TASK).catch(() => false);
    const always = places.length > 0 && (await Location.getBackgroundPermissionsAsync()).granted;
    await watchWhileOpen(places.length > 0 && !always && (await Location.getForegroundPermissionsAsync()).granted).catch(() => {});
    if (!always) {
      if (running) await Location.stopGeofencingAsync(TASK);
      kv.del(WATCHED);
      return;
    }
    const regions = places.map((p) => ({ identifier: p.id, latitude: p.lat, longitude: p.lng, radius: p.radius, notifyOnEnter: true, notifyOnExit: true }));
    const sign = JSON.stringify(regions);
    // Starting again makes iOS report every place you're already in, so don't unless something changed.
    if (running && kv.get(WATCHED) === sign) return;
    await Location.startGeofencingAsync(TASK, regions);
    kv.set(WATCHED, sign);
  }).catch(() => {});
  return queue;
}

export async function whereAmI(): Promise<Here | null> {
  try {
    if (!(await Location.requestForegroundPermissionsAsync()).granted) return null;
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? 100 };
  } catch {
    return null;
  }
}

export interface Found {
  name: string;
  address: string;
  lat: number;
  lng: number;
}
export async function searchPlaces(query: string): Promise<Found[]> {
  const hits = await Location.geocodeAsync(query);
  return Promise.all(hits.slice(0, 5).map(async (h) => {
    const address = await nameOf(h.latitude, h.longitude);
    return { name: query, address: address ?? query, lat: h.latitude, lng: h.longitude };
  }));
}
export async function nameOf(lat: number, lng: number): Promise<string | null> {
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    if (!a) return null;
    return [a.streetNumber && a.street ? `${a.streetNumber} ${a.street}` : (a.street ?? a.name), a.city, a.region].filter(Boolean).join(', ');
  } catch {
    return null;
  }
}
