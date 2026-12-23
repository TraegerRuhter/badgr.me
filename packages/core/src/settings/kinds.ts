/** The shapes a setting can take. Each knows how to salvage a bad stored value. */

export type Depth = 1 | 2 | 3 | 4 | 5;
export type On = "ios" | "web";

interface Base<V> {
  depth: Depth;
  group: Group;
  label: string;
  /** One line, only where the label can't carry it. */
  help?: string;
  default: V;
  /** Extra words that should find it in search. */
  words?: string;
  /** Only shown where it can do something. Absent = everywhere. */
  on?: On;
  /** Belongs to this device, so sync leaves it alone. */
  local?: true;
}

export interface Toggle extends Base<boolean> {
  kind: "toggle";
}
export interface Pick<V extends string> extends Base<V> {
  kind: "pick";
  options: readonly { value: V; label: string; note?: string }[];
}
export interface Num extends Base<number> {
  kind: "number";
  min: number;
  max: number;
  /** The stops the − and + keys walk through. */
  stops: readonly number[];
  /** How to say a value. */
  unit: "min" | "sec" | "ms" | "days" | "times" | "count" | "percent" | "px" | "x" | "deg" | "meters" | "hours";
  /** What the smallest value means, when it means "off". */
  zero?: string;
}
export interface Clock extends Base<number> {
  kind: "clock";
}
export interface Numbers extends Base<readonly number[]> {
  kind: "numbers";
  min: number;
  max: number;
  /** Exactly this many, or up to this many. */
  size: { exactly: number } | { from: number; to: number };
  as: "clock" | "duration" | "seconds";
}
export interface Text extends Base<string> {
  kind: "text";
  placeholder?: string;
  secret?: true;
  maxLength: number;
  check?: "url";
}
export interface Lines extends Base<readonly string[]> {
  kind: "lines";
  max: number;
  placeholder: string;
}
export interface Melody extends Base<string> {
  kind: "melody";
}
export interface Zone extends Base<string> {
  kind: "zone";
}

export type Def = Toggle | Pick<string> | Num | Clock | Numbers | Text | Lines | Melody | Zone;

export const GROUPS = {
  look: "Looks",
  nag: "Nagging",
  voice: "Attitude",
  snooze: "Snoozing",
  alerts: "Alarms",
  quiet: "Quiet hours",
  sound: "Sound and buzz",
  list: "The list",
  add: "Adding things",
  repeat: "Repeats and rounds",
  timers: "Timers",
  places: "Places",
  swipe: "Swipes",
  time: "Time",
  keep: "Backups and trash",
  sync: "Sync",
  import: "Apple Reminders",
  hood: "Under the hood",
} as const;
export type Group = keyof typeof GROUPS;

type Extra<D> = Partial<Omit<D, "kind" | "depth" | "group" | "label" | "default">>;

export const toggle = (depth: Depth, group: Group, label: string, def: boolean, x: Extra<Toggle> = {}): Toggle => ({
  kind: "toggle", depth, group, label, default: def, ...x,
});

export const pick = <const O extends readonly { value: string; label: string; note?: string }[]>(
  depth: Depth, group: Group, label: string, def: O[number]["value"], options: O, x: Extra<Pick<O[number]["value"]>> = {},
): Pick<O[number]["value"]> => ({ kind: "pick", depth, group, label, default: def, options, ...x });

export const num = (
  depth: Depth, group: Group, label: string, def: number, unit: Num["unit"], stops: readonly number[], x: Extra<Num> = {},
): Num => ({
  kind: "number", depth, group, label, default: def, unit, stops, min: stops[0], max: stops[stops.length - 1], ...x,
});

/** Minutes since midnight. */
export const clock = (depth: Depth, group: Group, label: string, def: number, x: Extra<Clock> = {}): Clock => ({
  kind: "clock", depth, group, label, default: def, ...x,
});

export const numbers = (
  depth: Depth, group: Group, label: string, def: readonly number[], as: Numbers["as"],
  size: Numbers["size"], range: [number, number], x: Extra<Numbers> = {},
): Numbers => ({ kind: "numbers", depth, group, label, default: def, as, size, min: range[0], max: range[1], ...x });

export const text = (depth: Depth, group: Group, label: string, x: Extra<Text> = {}): Text => ({
  kind: "text", depth, group, label, default: "", maxLength: 300, ...x,
});

export const lines = (depth: Depth, group: Group, label: string, placeholder: string, x: Extra<Lines> = {}): Lines => ({
  kind: "lines", depth, group, label, default: [], max: 40, placeholder, ...x,
});

export const melody = (depth: Depth, group: Group, label: string, def: string, x: Extra<Melody> = {}): Melody => ({
  kind: "melody", depth, group, label, default: def, ...x,
});

export const zone = (depth: Depth, group: Group, label: string, x: Extra<Zone> = {}): Zone => ({
  kind: "zone", depth, group, label, default: "", ...x,
});
