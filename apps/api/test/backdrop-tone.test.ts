import { describe, expect, it } from "vitest";
import {
  CONTRAST_LEAVE,
  CONTRAST_TAKE,
  contrast,
  legibility,
  luminance,
  over,
  parseColor,
  pickTone,
  type Rgba,
  type Sample,
  type Tone,
  type ToneLook
} from "../../web/src/lib/backdropTone";

const rgb = (r: number, g: number, b: number, a = 1): Rgba => ({ r, g, b, a });
const SAND = rgb(198, 193, 183);
const NAVY = rgb(81, 93, 104);
// The site's clear glass: next to no wash without the veil, a strong one with it.
const look = (tone: Tone): ToneLook => ({
  ink: tone.ink === "light" ? SAND : NAVY,
  wash:
    tone.ink === "light"
      ? rgb(27, 42, 62, tone.veil ? 0.88 : 0.04)
      : rgb(250, 246, 238, tone.veil ? 0.86 : 0.08)
});
const fill = (color: Sample, count = 12): Sample[] => Array.from({ length: count }, () => color);
const plain = (ink: "light" | "dark"): Tone => ({ ink, veil: false });

describe("backdrop tone colours", () => {
  it("reads the colour formats computed styles use", () => {
    expect(parseColor("rgb(33, 52, 72)")).toEqual(rgb(33, 52, 72));
    expect(parseColor("rgba(234, 224, 207, 0.04)")).toEqual(rgb(234, 224, 207, 0.04));
    expect(parseColor("rgb(250 246 238 / 76%)")).toEqual(rgb(250, 246, 238, 0.76));
    expect(parseColor("#07090c")).toEqual(rgb(7, 9, 12));
    expect(parseColor("#fff8")?.a).toBeCloseTo(0.533, 2);
    expect(parseColor("transparent")?.a).toBe(0);
    const srgb = parseColor("color(srgb 0.5 0.25 1 / 0.9)");
    expect(srgb?.r).toBeCloseTo(127.5, 6);
    expect(srgb?.g).toBeCloseTo(63.75, 6);
    expect(srgb?.b).toBe(255);
    expect(srgb?.a).toBe(0.9);
  });

  it("gives null for what it cannot read", () => {
    for (const text of ["", "none", "oklab(0.5 0 0)", "color(display-p3 1 0 0)", "rgb(a, b, c)"])
      expect(parseColor(text)).toBeNull();
    expect(parseColor(undefined)).toBeNull();
  });

  it("composites and measures contrast as WCAG does", () => {
    expect(over(rgb(0, 0, 0, 0.5), rgb(255, 255, 255))).toEqual(rgb(127.5, 127.5, 127.5));
    expect(over(rgb(10, 20, 30), rgb(255, 255, 255))).toEqual(rgb(10, 20, 30));
    expect(luminance(rgb(255, 255, 255))).toBeCloseTo(1, 6);
    expect(luminance(rgb(0, 0, 0))).toBe(0);
    expect(contrast(1, 0)).toBeCloseTo(21, 6);
    expect(contrast(0.2, 0.2)).toBe(1);
  });

  it("ignores one stray point and counts an unreadable one as black and white", () => {
    const dark = rgb(10, 14, 20);
    const one = [...fill(dark, 11), rgb(255, 255, 255)];
    expect(legibility(look(plain("light")), one)).toBeCloseTo(
      legibility(look(plain("light")), fill(dark)),
      6
    );
    const two = [...fill(dark, 10), rgb(255, 255, 255), rgb(255, 255, 255)];
    expect(legibility(look(plain("light")), two)).toBeLessThan(2);
    expect(legibility(look(plain("light")), [...fill(dark, 10), null, null])).toBeLessThan(
      legibility(look(plain("light")), fill(dark))
    );
    expect(legibility(look(plain("light")), [])).toBe(Infinity);
  });
});

describe("backdrop tone choice", () => {
  const pick = (base: "light" | "dark", current: Tone, samples: Sample[]) =>
    pickTone({ base, current, samples, look });

  it("leaves the bar as its theme makes it while that can be read", () => {
    expect(pick("light", plain("light"), fill(rgb(33, 52, 72)))).toEqual(plain("light"));
    expect(pick("dark", plain("dark"), fill(rgb(234, 224, 207)))).toEqual(plain("dark"));
    expect(pick("light", plain("light"), [])).toEqual(plain("light"));
  });

  it("takes the other ink over an evenly bright or dark backdrop", () => {
    expect(pick("light", plain("light"), fill(rgb(240, 240, 236)))).toEqual(plain("dark"));
    expect(pick("dark", plain("dark"), fill(rgb(6, 9, 13)))).toEqual(plain("light"));
  });

  it("takes the veil, under its own ink, where neither ink can be read", () => {
    const mixed = [...fill(rgb(245, 245, 240), 6), ...fill(rgb(8, 10, 14), 6)];
    expect(pick("light", plain("light"), mixed)).toEqual({ ink: "light", veil: true });
    expect(pick("dark", plain("dark"), mixed)).toEqual({ ink: "dark", veil: true });
    const mid = fill(rgb(120, 120, 120));
    expect(pick("light", plain("light"), mid).veil).toBe(true);
  });

  it("takes the veil where a picture cannot be read", () => {
    expect(pick("light", plain("light"), fill(null)).veil).toBe(true);
  });

  it("does not flicker around the threshold", () => {
    // A grey on which light ink reads between the two thresholds.
    let grey = 0;
    for (let v = 0; v < 255; v += 1) {
      const score = legibility(look(plain("light")), fill(rgb(v, v, v)));
      if (score < CONTRAST_TAKE && score > CONTRAST_LEAVE) grey = v;
    }
    expect(grey).toBeGreaterThan(0);
    const between = fill(rgb(grey, grey, grey));
    // Already plain: stays plain. Already veiled: stays veiled.
    expect(pick("light", plain("light"), between)).toEqual(plain("light"));
    expect(pick("light", { ink: "light", veil: true }, between)).toEqual({
      ink: "light",
      veil: true
    });
  });

  it("goes back to the theme's own look once that reads well again", () => {
    const dark = fill(rgb(20, 30, 44));
    expect(pick("light", { ink: "light", veil: true }, dark)).toEqual(plain("light"));
    expect(pick("light", plain("dark"), dark)).toEqual(plain("light"));
    expect(pick("dark", plain("light"), fill(rgb(240, 236, 228)))).toEqual(plain("dark"));
  });

  it("follows a change of theme", () => {
    // Was light ink by theme; the theme is now light and the page behind is light.
    expect(pick("dark", plain("light"), fill(rgb(234, 224, 207)))).toEqual(plain("dark"));
  });
});
