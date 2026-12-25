import * as Font from 'expo-font';
import { useEffect, useState } from 'react';
import type { Settings } from '@alarmed/core';
import { Platform } from 'react-native';
import { FILES } from './letters';

type Family = Settings['look.font'];

const done = new Set<Family>(['phone']);

/** True once the letters are ready, or after a second and a half without them: words beat waiting. */
export function useLetters(family: Family): boolean {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (done.has(family)) return undefined;
    let live = true;
    const go = () => {
      done.add(family);
      if (live) redraw((n) => n + 1);
    };
    const slow = setTimeout(go, Platform.OS === 'web' ? 1500 : 3000);
    Font.loadAsync(FILES[family]()).then(go, go).finally(() => clearTimeout(slow));
    return () => {
      live = false;
      clearTimeout(slow);
    };
  }, [family]);
  return done.has(family);
}
