/** The same letters, packed small by scripts/fonts.py. */
import type { Settings } from '@alarmed/core';

/** Only the letters in use are fetched. */
/* eslint-disable @typescript-eslint/no-require-imports */
export const FILES: Record<Settings['look.font'], () => Record<string, number>> = {
  // One family, drawn for a city's street signs: wide to read, narrow for signs, narrower for the time.
  badgr: () => ({
    Sofia: require('../../assets/fonts/Sofia.woff2'),
    SofiaSemi: require('../../assets/fonts/SofiaSemi.woff2'),
    SofiaHeavy: require('../../assets/fonts/SofiaHeavy.woff2'),
    SofiaLabel: require('../../assets/fonts/SofiaLabel.woff2'),
    SofiaCondensed: require('../../assets/fonts/SofiaCondensed.woff2'),
  }),
  soft: () => ({
    Bricolage: require('../../assets/fonts/Bricolage.woff2'),
    BricolageSemi: require('../../assets/fonts/BricolageSemi.woff2'),
    BricolageHeavy: require('../../assets/fonts/BricolageHeavy.woff2'),
    SofiaCondensed: require('../../assets/fonts/SofiaCondensed.woff2'),
  }),
  legible: () => ({
    Atkinson: require('../../assets/fonts/Atkinson.woff2'),
    AtkinsonBold: require('../../assets/fonts/AtkinsonBold.woff2'),
  }),
  mono: () => ({
    Mono: require('../../assets/fonts/Mono.woff2'),
    MonoBold: require('../../assets/fonts/MonoBold.woff2'),
  }),
  phone: () => ({}),
};
