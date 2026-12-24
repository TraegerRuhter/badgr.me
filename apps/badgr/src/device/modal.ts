import { useEffect, useState, type RefObject } from 'react';
import { Keyboard, type HostInstance } from 'react-native';

/** VoiceOver is kept inside by `aria-modal`. */
export const useModal = (_ref: RefObject<HostInstance | null>, _active: boolean, _onEscape: () => void): void => {};

export const refocus = (_ref: RefObject<HostInstance | null>): void => {};

export function useKeyboard(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardWillShow', (e) => setH(e.endCoordinates.height));
    const b = Keyboard.addListener('keyboardWillHide', () => setH(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return h;
}
export const useKeys = (_keys: (e: { key: string; meta: boolean; shift: boolean; typing: boolean; prevent: () => void }) => void): void => {};
export const paint = (_ground: string, _dark: boolean): void => {};
