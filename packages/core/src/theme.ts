/** Settings in, every colour, size and speed out. The app has no colours of its own. */
import { contrast, hexToOklch, luminance, mix, oklch, readable, tune } from "./color";
import type { Settings } from "./settings";

export interface Palette {
  /** Behind everything. */
  ground: string;
  /** Sheets, bars, keys: one step up. */
  raised: string;
  /** Pressed, or a key on a raised surface. */
  key: string;
  line: string;
  /** Round something you press. A shade firmer than a line. */
  edge: string;
  text: string;
  /** Second-rank text. Still readable: 4.5 to 1 on every surface. */
  quiet: string;
  accent: string;
  /** The accent as a solid block: the big button, the ringing screen. On paper it can be brighter than text may be. */
  fill: string;
  onFill: string;
  /** On a switch. */
  onAccent: string;
  /** Accent as a wash behind something. */
  accentWash: string;
  late: string;
  lateWash: string;
  onLate: string;
  good: string;
  /** The badger's stripe. */
  stripe: string;
  dark: boolean;
}

export interface Theme {
  color: Palette;
  /** Type sizes, already scaled. */
  type: { huge: number; title: number; head: number; body: number; small: number; time: number };
  /** Narrow letters can stand taller in the same space, so whatever is written in them does. */
  labelScale: number;
  /** Whether iOS may scale text on top of this. */
  followPhone: boolean;
  /** `label` is the narrow one: anything you press, and every heading. */
  font: { text: string; strong: string; heavy: string; label: string; digits: string };
  row: { pad: number; min: number };
  radius: { small: number; medium: number; large: number };
  icon: { stroke: number; filled: boolean };
  stripe: number;
  motion: { ms: (base: number) => number; bounce: number; still: boolean };
  boldTitles: boolean;
  face: boolean;
}

type Coat = { ground: string; raised: string; key: string; line: string; text: string; quiet: string; accent: string; stripe: string };

const COATS: Record<Settings["look.coat"], { dark: Coat; light: Coat }> = {
  badger: {
    dark: { ground: "#101113", raised: "#17181b", key: "#26282d", line: "#2f3238", text: "#f4f2ea", quiet: "#a3a7ae", accent: "#f0a32f", stripe: "#f4f2ea" },
    light: { ground: "#f2f1ec", raised: "#ffffff", key: "#e4e2da", line: "#d5d2c8", text: "#1b1c1e", quiet: "#5a5d63", accent: "#b26a00", stripe: "#1b1c1e" },
  },
  oled: {
    dark: { ground: "#000000", raised: "#0c0d0f", key: "#1f2125", line: "#282a2f", text: "#f4f2ea", quiet: "#a0a4ab", accent: "#f0a32f", stripe: "#f4f2ea" },
    light: { ground: "#ffffff", raised: "#f4f4f4", key: "#e6e6e6", line: "#d6d6d6", text: "#0d0d0e", quiet: "#595b60", accent: "#b26a00", stripe: "#0d0d0e" },
  },
  graphite: {
    dark: { ground: "#16191d", raised: "#20242a", key: "#2c3139", line: "#363c46", text: "#eef1f5", quiet: "#a2aab6", accent: "#7fb2ff", stripe: "#c9d3e0" },
    light: { ground: "#eef0f3", raised: "#ffffff", key: "#dfe3e8", line: "#cdd3da", text: "#15181c", quiet: "#565d68", accent: "#1f62c4", stripe: "#2b323c" },
  },
  honey: {
    dark: { ground: "#0b0b0b", raised: "#191919", key: "#292929", line: "#3a3a3a", text: "#ffffff", quiet: "#b4b4b4", accent: "#ffffff", stripe: "#ffffff" },
    light: { ground: "#ffffff", raised: "#f1f1f1", key: "#e2e2e2", line: "#c9c9c9", text: "#000000", quiet: "#4e4e4e", accent: "#000000", stripe: "#000000" },
  },
  alarmed: {
    dark: { ground: "#101310", raised: "#1a1e1a", key: "#262b26", line: "#313831", text: "#eef3ec", quiet: "#a0a99f", accent: "#58c04b", stripe: "#58c04b" },
    light: { ground: "#f2f5f1", raised: "#ffffff", key: "#e0e6de", line: "#cfd7cd", text: "#141814", quiet: "#545d53", accent: "#22751a", stripe: "#22751a" },
  },
};

const FONTS: Record<Settings["look.font"], Theme["font"]> = {
  badgr: { text: "Sofia", strong: "SofiaSemi", heavy: "SofiaHeavy", label: "SofiaLabel", digits: "SofiaCondensed" },
  soft: { text: "Bricolage", strong: "BricolageSemi", heavy: "BricolageHeavy", label: "BricolageSemi", digits: "SofiaCondensed" },
  phone: { text: "", strong: "", heavy: "", label: "", digits: "" },
  legible: { text: "Atkinson", strong: "AtkinsonBold", heavy: "AtkinsonBold", label: "AtkinsonBold", digits: "AtkinsonBold" },
  mono: { text: "Mono", strong: "MonoBold", heavy: "MonoBold", label: "MonoBold", digits: "MonoBold" },
};

export function theme(s: Settings, phone: { dark: boolean; reduceMotion: boolean }): Theme {
  const dark = s["look.mode"] === "system" ? phone.dark : s["look.mode"] === "dark";
  const coat = COATS[s["look.coat"]][dark ? "dark" : "light"];
  // Text has to work on the lightest thing it can sit on (dark) or the darkest (light): a key.
  const worst = coat.key;

  let accent = coat.accent;
  if (s["look.hue"] >= 0) accent = oklch(dark ? 0.78 : 0.52, 0.15, s["look.hue"]);
  if (s["look.chroma"] !== 1) accent = tune(accent, (x) => ({ ...x, c: x.c * s["look.chroma"] }));
  accent = readable(accent, worst, 4.5);

  const amber = !dark && s["look.hue"] < 0 && coat.accent === "#b26a00" && s["look.chroma"] === 1;
  const fill = amber ? "#f0a32f" : accent;

  const push = s["look.contrast"];
  const quiet = readable(
    push === 1 ? coat.quiet : tune(coat.quiet, (x) => ({ ...x, l: x.l + (hexToOklch(coat.text).l - x.l) * (push - 1) * 1.6 })),
    worst,
    push < 1 ? 3 : 4.5,
  );
  const line = push === 1 ? coat.line : tune(coat.line, (x) => ({ ...x, l: x.l + (dark ? 1 : -1) * (push - 1) * 0.35 }));
  const late = readable(dark ? "#ff7a66" : "#b3261e", worst, 4.5);
  const good = readable(dark ? "#6fcf87" : "#1d7a3a", worst, 4.5);
  const ink = (on: string) => (contrast("#17120a", on) >= contrast("#ffffff", on) ? "#17120a" : "#ffffff");

  const k = s["look.size"];
  const size = (n: number) => Math.round(n * k * 2) / 2;
  const dense = { tight: 0, regular: 1, roomy: 2 }[s["look.density"]];
  const still = s["look.motion"] === "none";
  const less = still || s["look.motion"] === "less" || (s["look.motion"] === "auto" && phone.reduceMotion);
  const round = s["look.corners"];
  const font = FONTS[s["look.font"]];

  return {
    color: {
      ...coat, quiet, line, edge: mix(line, quiet, dark ? 0.12 : 0.3), accent, fill, onFill: ink(fill), onAccent: ink(accent), accentWash: mix(coat.ground, accent, dark ? 0.06 : 0.14),
      late, lateWash: mix(coat.ground, late, dark ? 0.06 : 0.12), onLate: ink(late), good, dark: luminance(coat.ground) < 0.18,
    },
    type: { huge: size(44), title: size(26), head: size(17), body: size(15.5), small: size(13), time: size(23) },
    labelScale: s["look.font"] === "badgr" ? 1.14 : 0.96,
    followPhone: s["look.phoneSize"],
    font,
    row: { pad: [7, 11, 16][dense], min: [48, 58, 70][dense] },
    radius: { small: 6 * round, medium: 12 * round, large: 22 * round },
    icon: { stroke: s["look.boldIcons"] ? 2.6 : 1.9, filled: s["look.fillIcons"] },
    stripe: s["look.stripe"],
    motion: {
      ms: (base) => (still ? 0 : Math.round((less ? Math.min(base, 120) : base) * s["look.speed"])),
      bounce: less ? 0 : s["look.spring"],
      still: less,
    },
    boldTitles: s["look.boldTitles"],
    face: s["look.face"],
  };
}

/** A category colour, made readable on this theme. */
export const ownColor = (hex: string, t: Theme): string => (/^#[0-9a-f]{6}$/i.test(hex) ? readable(hex, t.color.raised, 3) : t.color.quiet);

/** The burrow: each layer of Settings is a shade further underground. Everything on it stays readable. */
export function underground(t: Theme, depth: 1 | 2 | 3 | 4 | 5): Theme {
  if (depth === 1) return t;
  const c = t.color;
  const ground = c.dark
    ? [mix(c.ground, "#5a3818", 0.16), mix(c.ground, "#5a3818", 0.3), mix("#0a0705", "#5a3818", 0.16), "#070403"][depth - 2]
    : [mix(c.ground, "#b07a3c", 0.1), mix(c.ground, "#b07a3c", 0.18), mix(c.ground, "#8a5a2b", 0.24), mix(c.ground, "#6b4420", 0.3)][depth - 2];
  const key = mix(ground, c.text, c.dark ? 0.03 : 0.12);
  const fix = (hex: string) => readable(hex, key, 4.5);
  return { ...t, color: { ...c, ground, raised: mix(ground, c.text, c.dark ? 0.012 : 0.05), key, line: mix(ground, c.text, c.dark ? 0.05 : 0.2), edge: mix(ground, c.text, c.dark ? 0.09 : 0.34), quiet: fix(c.quiet), accent: fix(c.accent), late: fix(c.late), good: fix(c.good) } };
}
