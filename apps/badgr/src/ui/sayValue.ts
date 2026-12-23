import { REGISTRY, melodyName, sayClock, sayDistance, sayDuration, sayMinute, type Def, type Key, type Num, type Settings } from '@alarmed/core';
import { usesMiles } from '../device/locale';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function sayNumber(d: Num, v: number, s: Settings): string {
  if (d.zero && v === Math.min(...d.stops)) return d.zero;
  switch (d.unit) {
    case 'min': return sayDuration(v);
    case 'sec': return sayDuration(v / 60);
    case 'ms': return v % 1000 === 0 ? plural(v / 1000, 'second') : `${v} ms`;
    case 'days': return plural(v, 'day');
    case 'times': return v === 1 ? 'Once' : `${v} times`;
    case 'count': return String(v);
    case 'percent': return `${Math.round(v * 100)}%`;
    case 'px': return `${v} px`;
    case 'x': return `${v}×`;
    case 'deg': return `${v}°`;
    case 'meters': return sayDistance(v, s, usesMiles);
    case 'hours': return sayMinute(v * 60, s);
  }
}

/** Any setting's value, in words. */
export function sayValue(key: Key, s: Settings): string {
  const d = REGISTRY[key] as Def;
  const v = s[key] as never;
  switch (d.kind) {
    case 'toggle': return v ? 'On' : 'Off';
    case 'pick': return d.options.find((o) => o.value === v)?.label ?? String(v);
    case 'number': return sayNumber(d, v, s);
    case 'clock': return sayMinute(v, s);
    case 'numbers': return (v as number[]).map((n) => (d.as === 'clock' ? sayMinute(n, s) : d.as === 'seconds' ? sayClock(n * 1000) : sayDuration(n))).join(', ');
    case 'text': return v === '' ? 'Not set' : d.secret ? '••••••' : (v as string);
    case 'lines': return (v as string[]).length ? plural((v as string[]).length, 'line') : 'None yet';
    case 'melody': return melodyName(v);
    case 'zone': return v === '' ? 'Where I am' : (v as string).replace(/_/g, ' ');
  }
}
