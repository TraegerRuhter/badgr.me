/** OKLCH, because equal steps look equal, and WCAG contrast, because looking fine to me isn't proof. */
export interface Oklch {
  l: number;
  c: number;
  h: number;
}
const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function channels(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
}
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG 2 contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function hexToOklch(hex: string): Oklch {
  const [r, g, b] = channels(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
function rgb({ l, c, h }: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
}
/** Pulls colour in until it fits the screen, keeping lightness and hue. */
export function oklch(l: number, c: number, h: number): string {
  let chroma = c;
  let out = rgb({ l, c: chroma, h });
  for (let i = 0; i < 24 && out.some((v) => v < -0.0005 || v > 1.0005); i++) {
    chroma *= 0.92;
    out = rgb({ l, c: chroma, h });
  }
  return `#${out.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, "0")).join("")}`;
}
export const tune = (hex: string, f: (x: Oklch) => Oklch): string => {
  const x = f(hexToOklch(hex));
  return oklch(Math.min(1, Math.max(0, x.l)), Math.max(0, x.c), x.h);
};
export const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [channels(a), channels(b)];
  return `#${x.map((v, i) => Math.round(toGamma(v + (y[i] - v) * t) * 255).toString(16).padStart(2, "0")).join("")}`;
};
/** Same colour, moved lighter or darker until it can be read on `on`. */
export function readable(hex: string, on: string, ratio: number): string {
  if (contrast(hex, on) >= ratio) return hex;
  const dir = luminance(on) < 0.18 ? 1 : -1;
  const x = hexToOklch(hex);
  for (let l = x.l; l >= 0 && l <= 1; l += dir * 0.01) {
    const c = oklch(l, x.c, x.h);
    if (contrast(c, on) >= ratio) return c;
  }
  return dir > 0 ? "#ffffff" : "#000000";
}
