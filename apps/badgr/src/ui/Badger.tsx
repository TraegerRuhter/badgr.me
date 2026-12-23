import { memo } from 'react';
import Svg, { G, Path } from 'react-native-svg';
import { mood } from '@alarmed/core';
import * as B from './badger';
import { useTheme } from './theme';

const CREAM = '#f4f2ea';
const FUR = '#1d1e21';
const GREY = '#8d9097';

/** The badger's face. `level` is how long you've been ignoring something. */
export const Badger = memo(function Badger({ size = 40, level = 0, small }: { size?: number; level?: number; small?: boolean }) {
  const t = useTheme();
  const m = mood(level);
  const dark = t.color.dark;
  const eye = m >= 4 ? t.color.late : m >= 3 ? '#ffb03a' : CREAM;
  // On paper the white parts need an edge; at night the black parts do.
  const edge = dark ? GREY : FUR;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <Path d={B.EAR_LEFT} fill={FUR} stroke={edge} strokeWidth={dark ? 0 : 2} />
      <Path d={B.EAR_RIGHT} fill={FUR} stroke={edge} strokeWidth={dark ? 0 : 2} />
      <Path d={B.EAR_TIP_LEFT} fill={CREAM} />
      <Path d={B.EAR_TIP_RIGHT} fill={CREAM} />
      <Path d={B.HEAD} fill={CREAM} stroke={dark ? CREAM : FUR} strokeWidth={dark ? 1 : 3.5} strokeLinejoin="round" />
      <Path d={B.MASK_LEFT} fill={FUR} />
      <Path d={B.MASK_RIGHT} fill={FUR} />
      <Path d={B.CHEEK_LEFT} fill={CREAM} />
      <Path d={B.CHEEK_RIGHT} fill={CREAM} />
      {m >= 4 && <Path d={B.TEETH} fill={CREAM} stroke={FUR} strokeWidth={1.4} strokeLinejoin="round" />}
      <Path d={B.NOSE} fill={FUR} />
      {!small && <Path d="M46.500 83.500C47.500 82.300 49.500 82 51 82.300" stroke={GREY} strokeWidth={1.6} strokeLinecap="round" fill="none" />}
      <Path d={B.EYES[m]} fill={eye} />
      <G transform={B.mirror}>
        <Path d={B.EYES[m]} fill={eye} />
      </G>
    </Svg>
  );
});
