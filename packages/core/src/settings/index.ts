import type { SettingsBag } from "../model";
import { isTimeZone, ms, stampAfter } from "../time";
import type { Clock, Def, Depth, Lines, Melody, Num, Numbers, Pick, Text, Toggle, Zone } from "./kinds";
import { KEYS, REGISTRY, type Key, type Registry } from "./registry";
import { isMelody } from "../melodies";

export * from "./kinds";
export * from "./registry";

type ValueOf<D> = D extends Toggle ? boolean
  : D extends Num | Clock ? number
  : D extends Numbers ? readonly number[]
  : D extends Lines ? readonly string[]
  : D extends Pick<infer V> ? V
  : D extends Text | Melody | Zone ? string
  : never;

export type Settings = { readonly [K in Key]: ValueOf<Registry[K]> };

export const DEPTHS: Record<Depth, { name: string; line: string; dig: string }> = {
  1: { name: "Basic", line: "The stuff people actually change.", dig: "" },
  2: { name: "A bit more", line: "Fair enough. A few more.", dig: "A bit more" },
  3: { name: "Woah, still more", line: "It’s getting dark down here.", dig: "Woah, still more" },
  4: { name: "Are you sure?", line: "Nobody has been down here in a while.", dig: "Are you sure?" },
  5: { name: "Come on dude, this is too much", line: "This is where the badger lives. Wipe your feet.", dig: "Come on dude, this is too much" },
};

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The stored value if it is usable, else null. Numbers are pulled into range rather than thrown away. */
export function salvage(def: Def, value: unknown): unknown {
  switch (def.kind) {
    case "toggle":
      return typeof value === "boolean" ? value : null;
    case "pick":
      return def.options.some((o) => o.value === value) ? value : null;
    case "number":
      return finite(value) ? Math.min(def.max, Math.max(def.min, value)) : null;
    case "clock":
      return finite(value) && value >= 0 && value < 1440 ? Math.floor(value) : null;
    case "numbers": {
      if (!Array.isArray(value)) return null;
      const list = value.filter(finite).map((n) => Math.min(def.max, Math.max(def.min, Math.round(n))));
      if ("exactly" in def.size) return list.length === def.size.exactly ? list : null;
      return list.length >= def.size.from ? list.slice(0, def.size.to) : null;
    }
    case "text":
      return typeof value === "string" ? value.slice(0, def.maxLength) : null;
    case "lines":
      return Array.isArray(value)
        ? value.filter((l): l is string => typeof l === "string").map((l) => l.slice(0, 200)).slice(0, def.max)
        : null;
    case "melody":
      return typeof value === "string" && isMelody(value) ? value : null;
    case "zone":
      return value === "" || isTimeZone(value) ? value : null;
  }
}

export const DEFAULTS: Settings = Object.freeze(
  Object.fromEntries(KEYS.map((k) => [k, REGISTRY[k].default])),
) as unknown as Settings;

/** Defaults with the person's changes on top. A setting nobody knows, or a mangled one, is ignored. */
export function resolve(bag: Pick2<SettingsBag, "values"> | null | undefined): Settings {
  const out: Record<string, unknown> = { ...DEFAULTS };
  const values = bag?.values;
  if (values) {
    for (const key of KEYS) {
      if (!(key in values)) continue;
      const v = salvage(REGISTRY[key], values[key]);
      if (v !== null) out[key] = v;
    }
  }
  return out as unknown as Settings;
}
type Pick2<T, K extends keyof T> = { [P in K]: T[P] };

export const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Setting something back to its default forgets it, so better defaults later still reach you. */
export function change<K extends Key>(bag: SettingsBag, key: K, value: Settings[K], at: string): SettingsBag {
  const clean = salvage(REGISTRY[key], value);
  if (clean === null) return bag;
  const values = { ...bag.values };
  if (same(clean, REGISTRY[key].default)) delete values[key];
  else values[key] = clean;
  return { values, at: { ...bag.at, [key]: stampAfter(ms(at) ?? 0, bag.at[key]) } };
}

export const isChanged = (bag: SettingsBag, key: Key): boolean => key in bag.values;

/** Next stop for the − and + keys, from wherever the value is. */
export function step(def: Num, value: number, dir: 1 | -1): number {
  const stops = [...def.stops].sort((a, b) => a - b);
  // A "zero" that means unlimited belongs past the end: 20, 30, 50, until it's done.
  const endless = def.zero && /^Until/.test(def.zero) ? stops.shift() : undefined;
  const line = endless === undefined ? stops : [...stops, endless];
  const at = line.indexOf(value);
  if (at >= 0) return line[Math.min(line.length - 1, Math.max(0, at + dir))];
  if (dir > 0) return stops.find((s) => s > value) ?? line[line.length - 1];
  return [...stops].reverse().find((s) => s < value) ?? line[0];
}

/** Settings that match a search, across every depth. */
export function searchSettings(query: string, on: "ios" | "web"): Key[] {
  // A phone types one kind of apostrophe and a keyboard the other.
  const flat = (x: string) => x.toLowerCase().replace(/[’‘]/g, "'");
  const words = flat(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return KEYS.filter((k) => {
    const d: Def = REGISTRY[k];
    if (d.on && d.on !== on) return false;
    const options = d.kind === "pick" ? d.options.map((o) => `${o.label} ${o.note ?? ""}`).join(" ") : "";
    const hay = flat(`${d.label} ${d.help ?? ""} ${d.words ?? ""} ${options} ${k}`);
    return words.every((w) => hay.includes(w));
  });
}
