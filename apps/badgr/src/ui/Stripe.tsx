/** The badger's stripe: it runs down the page between the time and the thing, and holds the list together. */
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { T, useTheme } from './theme';

export const EDGE = 12;
export const RAIL = 24;
export function useColumns(): { time: number; rail: number; title: number } {
  const t = useTheme();
  const time = Math.round(t.type.time * 2.95);
  return { time, rail: RAIL, title: EDGE + time + RAIL };
}

/** One length of it. Rows draw their own, so it never has to be measured. */
export function Stripe({ color, end }: { color?: string; end?: 'top' | 'bottom' }) {
  const t = useTheme();
  if (!t.stripe) return <View style={styles.rail} />;
  return (
    <View style={styles.rail} pointerEvents="none">
      <View
        style={[
          { width: t.stripe, backgroundColor: color ?? t.color.stripe, flex: 1 },
          end === 'top' && { borderTopLeftRadius: t.stripe, borderTopRightRadius: t.stripe },
          end === 'bottom' && { borderBottomLeftRadius: t.stripe, borderBottomRightRadius: t.stripe },
        ]}
      />
    </View>
  );
}

/** One scratch for every time it has nagged. Past six, it says how many. */
export function Claws({ n }: { n: number }) {
  const t = useTheme();
  if (n <= 0) return null;
  const shown = Math.min(n, n > 6 ? 4 : 6);
  return (
    <View style={styles.claws} aria-label={`${n} ${n === 1 ? 'badgr' : 'badgrs'} so far`} role="img">
      <Svg width={shown * 7 + 5} height={24} viewBox={`0 0 ${shown * 7 + 5} 24`} aria-hidden>
        {Array.from({ length: shown }, (_, i) => {
          const x = i * 7;
          // Never quite the same twice, but always the same for the same claw.
          const lean = [0, 1.2, -0.6, 0.8, -1, 0.4][i];
          return <Path key={i} d={`M${x + 9 + lean} ${1 + (i % 2)}C${x + 7} 8 ${x + 4} 15 ${x + 0.5} ${23 - ((i * 3) % 4)}C${x + 5} 17 ${x + 9} 9 ${x + 10.6 + lean} ${2 + (i % 2)}Z`} fill={t.color.late} />;
        })}
      </Svg>
      {n > 6 && <T size="small" weight="strong" ink="late">×{n}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { width: RAIL, alignItems: 'center', alignSelf: 'stretch' },
  claws: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
