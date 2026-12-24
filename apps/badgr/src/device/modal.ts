import { useEffect, useState, type RefObject } from 'react';
import { Keyboard, useWindowDimensions, type HostInstance } from 'react-native';

/** VoiceOver is kept inside by `aria-modal`. */
export const useModal = (_ref: RefObject<HostInstance | null>, _active: boolean, _onEscape: () => void): void => {};

export const refocus = (_ref: RefObject<HostInstance | null>): void => {};

/** Put the keyboard away. */
export const stopTyping = (): void => Keyboard.dismiss();

export interface Room {
  /** How tall the page is, keyboard or not. */
  height: number;
  /** How much of its foot the on-screen keyboard covers. */
  covered: number;
  /** The keyboard is up. */
  typing: boolean;
}
export function useRoom(): Room {
  const { height } = useWindowDimensions();
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardWillShow', (e) => setCovered(e.endCoordinates.height));
    const b = Keyboard.addListener('keyboardWillHide', () => setCovered(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  // With a real keyboard plugged in, only a thin bar comes up. That's no reason to rearrange things.
  return { height, covered, typing: covered > 120 };
}
export const useKeys = (_keys: (e: { key: string; meta: boolean; shift: boolean; typing: boolean; prevent: () => void }) => void): void => {};
export const paint = (_ground: string, _dark: boolean): void => {};
