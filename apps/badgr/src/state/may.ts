/** Whether badgr.me may notify, kept in one place so every screen hears the moment it changes. */
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { askPermission, permission, type Permission } from '../device/notify';

let may: Permission | null = null;
const listeners = new Set<() => void>();

export async function lookMay(): Promise<Permission> {
  const now = await permission();
  if (now !== may) {
    may = now;
    listeners.forEach((f) => f());
  }
  return now;
}
export async function askMay(): Promise<Permission> {
  await askPermission();
  return lookMay();
}
export function onMay(f: (may: Permission | null) => void): () => void {
  const g = () => f(may);
  listeners.add(g);
  return () => void listeners.delete(g);
}
const subscribe = (f: () => void) => onMay(f);
const read = () => may;
export const useMay = (): Permission | null => useSyncExternalStore(subscribe, read, read);

/** It can change behind our back, in the phone's own Settings. */
export function watchMay(): void {
  void lookMay();
  AppState.addEventListener('change', (to) => to === 'active' && void lookMay());
}
