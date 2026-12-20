/**
 * Which ink a glass bar should use over whatever lies behind it. Pure: the sampling is in
 * useBackdropTone.ts.
 *
 * A bar has four possible looks: light or dark ink, each with the glass as configured or with a
 * veil (a much stronger wash). It keeps the look its surroundings give it until that can no longer
 * be read, then takes the mildest change that can.
 */

export type Rgba = { r: number; g: number; b: number; a: number };
export type Ink = "light" | "dark";
export type Tone = { ink: Ink; veil: boolean };
/** How a tone looks: the colour of its marks and the wash its glass lays over the backdrop. */
export type ToneLook = { ink: Rgba; wash: Rgba };
/** A point behind the bar; null where it could not be read (an image another site will not share). */
export type Sample = Rgba | null;

/** Below this the current look is given up … */
export const CONTRAST_LEAVE = 3;
/** … and a look is only taken, or gone back to, above this. The gap keeps it from flickering. */
export const CONTRAST_TAKE = 4;

const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

/** rgb(), rgba(), color(srgb …) and #hex, as computed styles and data attributes give them. */
export function parseColor(input: string | null | undefined): Rgba | null {
  if (!input) return null;
  const text = input.trim().toLowerCase();
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const hex = text.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    const h = hex[1];
    if (h.length === 3 || h.length === 4) {
      const [r, g, b, a] = [...h].map((c) => parseInt(c + c, 16));
      return { r, g, b, a: a === undefined ? 1 : a / 255 };
    }
    if (h.length === 6 || h.length === 8) {
      const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
      return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
    }
    return null;
  }
  const fn = text.match(/^(rgba?|color)\(([^)]*)\)$/);
  if (!fn) return null;
  const srgb = fn[1] === "color";
  let body = fn[2].trim();
  if (srgb) {
    if (!body.startsWith("srgb ")) return null;
    body = body.slice(5);
  }
  const parts = body.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const channel = (part: string) => {
    const value = parseFloat(part);
    if (!Number.isFinite(value)) return NaN;
    if (part.endsWith("%")) return (value / 100) * 255;
    return srgb ? value * 255 : value;
  };
  const alpha = (part: string | undefined) => {
    if (part === undefined) return 1;
    const value = parseFloat(part);
    if (!Number.isFinite(value)) return NaN;
    return part.endsWith("%") ? value / 100 : value;
  };
  const color = {
    r: channel(parts[0]),
    g: channel(parts[1]),
    b: channel(parts[2]),
    a: alpha(parts[3])
  };
  if ([color.r, color.g, color.b, color.a].some(Number.isNaN)) return null;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return {
    r: clamp(color.r, 255),
    g: clamp(color.g, 255),
    b: clamp(color.b, 255),
    a: clamp(color.a, 1)
  };
}

/** `top` laid over `bottom`. */
export function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top.a + bottom.a * (1 - top.a);
  if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (t: number, b: number) => (t * top.a + b * bottom.a * (1 - top.a)) / a;
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a };
}

/** WCAG relative luminance of an opaque colour. */
export function luminance(color: Rgba) {
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

export function contrast(a: number, b: number) {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * How well a look reads over the samples: the contrast of its ink against the backdrop seen through
 * its wash, at the second-worst point (one stray point does not decide for the whole bar). A point
 * that could not be read counts as both black and white.
 */
export function legibility(look: ToneLook, samples: Sample[]) {
  const ratios: number[] = [];
  for (const sample of samples) {
    for (const backdrop of sample ? [sample] : [BLACK, WHITE]) {
      const seen = over(look.wash, { ...backdrop, a: 1 });
      const ink = over(look.ink, seen);
      ratios.push(contrast(luminance(ink), luminance(seen)));
    }
  }
  if (!ratios.length) return Infinity;
  ratios.sort((a, b) => a - b);
  return ratios[Math.min(1, ratios.length - 1)];
}

export function sameTone(a: Tone, b: Tone) {
  return a.ink === b.ink && a.veil === b.veil;
}

const key = (tone: Tone) => `${tone.ink}${tone.veil ? "+veil" : ""}`;

/**
 * The tone to show. `base` is the ink the surroundings give the bar (its theme); the order of
 * preference is: as it is, the other ink, the veil under its own ink, the veil under the other.
 */
export function pickTone(input: {
  base: Ink;
  current: Tone;
  samples: Sample[];
  look: (tone: Tone) => ToneLook;
}): Tone {
  const { base, current, samples, look } = input;
  const other: Ink = base === "light" ? "dark" : "light";
  const order: Tone[] = [
    { ink: base, veil: false },
    { ink: other, veil: false },
    { ink: base, veil: true },
    { ink: other, veil: true }
  ];
  if (!samples.length) return current;
  const scores = new Map(order.map((tone) => [key(tone), legibility(look(tone), samples)]));
  const score = (tone: Tone) => scores.get(key(tone)) ?? 0;
  const rank = (tone: Tone) => order.findIndex((entry) => sameTone(entry, tone));
  const best =
    order.find((tone) => score(tone) >= CONTRAST_TAKE) ??
    // Nothing reads well: a veil that reads at all, the bar's own ink first.
    order.find((tone) => tone.veil && score(tone) >= CONTRAST_LEAVE) ??
    order.reduce((a, b) => (score(b) > score(a) ? b : a));
  if (sameTone(best, current)) return current;
  // Still readable, and nothing milder has become good enough: stay.
  if (score(current) >= CONTRAST_LEAVE && rank(current) <= rank(best)) return current;
  return best;
}
