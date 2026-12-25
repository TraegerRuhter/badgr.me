import Svg, { Path } from 'react-native-svg';
import { ICONS, type IconName } from './icons';
import { useTheme } from './theme';

/** Shapes that make sense filled. The rest are lines and stay lines. */
const SOLID = new Set<IconName>(['bell', 'pin', 'timer', 'play', 'skip', 'flag', 'heart', 'snooze', 'note', 'lock', 'tag', 'box', 'trash', 'calendar', 'clock']);

export function Icon({ name, size = 22, color, solid }: { name: IconName; size?: number; color?: string; solid?: boolean }) {
  const t = useTheme();
  const ink = color ?? t.color.text;
  const fill = (solid || t.icon.filled) && SOLID.has(name);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <Path d={ICONS[name]} stroke={ink} strokeWidth={t.icon.stroke} strokeLinecap="round" strokeLinejoin="round" fill={fill ? ink : 'none'} fillOpacity={fill ? 0.28 : 0} />
    </Svg>
  );
}
