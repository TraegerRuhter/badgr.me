import * as Font from 'expo-font';
import { useEffect, useState } from 'react';
import type { Settings } from '@alarmed/core';
import { Platform } from 'react-native';

type Family = Settings['look.font'];

/** Only the letters in use are fetched. */
const FILES: Record<Family, () => Record<string, number>> = {
  // One family, drawn for a city's street signs: wide to read, narrow for signs, narrower for the time.
  badgr: () => ({
    Sofia: require('@expo-google-fonts/sofia-sans/400Regular/SofiaSans_400Regular.ttf'),
    SofiaSemi: require('@expo-google-fonts/sofia-sans/600SemiBold/SofiaSans_600SemiBold.ttf'),
    SofiaHeavy: require('@expo-google-fonts/sofia-sans/800ExtraBold/SofiaSans_800ExtraBold.ttf'),
    SofiaLabel: require('@expo-google-fonts/sofia-sans-condensed/700Bold/SofiaSansCondensed_700Bold.ttf'),
    SofiaCondensed: require('@expo-google-fonts/sofia-sans-extra-condensed/800ExtraBold/SofiaSansExtraCondensed_800ExtraBold.ttf'),
  }),
  soft: () => ({
    Bricolage: require('@expo-google-fonts/bricolage-grotesque/400Regular/BricolageGrotesque_400Regular.ttf'),
    BricolageSemi: require('@expo-google-fonts/bricolage-grotesque/600SemiBold/BricolageGrotesque_600SemiBold.ttf'),
    BricolageHeavy: require('@expo-google-fonts/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf'),
    SofiaCondensed: require('@expo-google-fonts/sofia-sans-extra-condensed/800ExtraBold/SofiaSansExtraCondensed_800ExtraBold.ttf'),
  }),
  legible: () => ({
    Atkinson: require('@expo-google-fonts/atkinson-hyperlegible-next/400Regular/AtkinsonHyperlegibleNext_400Regular.ttf'),
    AtkinsonBold: require('@expo-google-fonts/atkinson-hyperlegible-next/700Bold/AtkinsonHyperlegibleNext_700Bold.ttf'),
  }),
  mono: () => ({
    Mono: require('@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf'),
    MonoBold: require('@expo-google-fonts/jetbrains-mono/700Bold/JetBrainsMono_700Bold.ttf'),
  }),
  phone: () => ({}),
};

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
