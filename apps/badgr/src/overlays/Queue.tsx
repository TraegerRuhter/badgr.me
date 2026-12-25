import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { alertMelody, alertText, melodyName, parts, planAlerts, sayWhen, type AlertKind } from '@alarmed/core';
import { heldByPhone } from '../device/notify';
import { freshLines } from '../state/do';
import { useNow } from '../state/clock';
import { use, useSettings } from '../state/store';
import { Sheet } from '../ui/Sheet';
import { T, useTheme } from '../ui/theme';

const KIND: Record<AlertKind, string> = { heads: 'Heads-up', main: 'Alarm', round: 'Round', nag: 'Badgr', place: 'Place', timer: 'Timer', timerNag: 'Timer badgr', step: 'Step', refill: 'Queue low' };

/** Exactly what has been lined up, to the second. */
export function Queue({ onClose, under }: { onClose: () => void; under: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const doc = use((x) => x.doc);
  const now = useNow();
  const [held, setHeld] = useState<number | null>(null);
  useEffect(() => {
    void heldByPhone().then(setHeld);
  }, [doc]);
  const plan = planAlerts(doc, s, now);
  return (
    <Sheet title="Alarm queue" onClose={onClose} under={under} short>
      <T ink="quiet">{plan.alerts.length} lined up{held !== null ? `, ${held} held by the phone` : ''}.{plan.until !== null ? ` That’s all of them until ${sayWhen(plan.until, now, s)}. Opening badgr.me sets more, and it asks if you haven’t.` : ''}</T>
      {plan.alerts.map((a) => {
        const text = alertText(a, doc, s, freshLines());
        const tune = alertMelody(a, doc, s);
        return (
          <View key={a.key} style={{ borderBottomWidth: 1, borderBottomColor: t.color.line, paddingVertical: 8 }}>
            <T weight="strong">{sayWhen(a.at, now, s)}<T ink="quiet" size="small">{`  :${String(parts(a.at).s).padStart(2, '0')}`}</T></T>
            <T numberOfLines={2}>{text.title}{text.body ? <T ink="quiet">{`  ${text.body}`}</T> : null}</T>
            <T size="small" ink="quiet">{[a.nag ? `${KIND[a.kind]} ${a.nag}` : KIND[a.kind], a.hushed ? 'hushed' : tune ? melodyName(tune) : 'silent'].join(' · ')}</T>
          </View>
        );
      })}
    </Sheet>
  );
}
