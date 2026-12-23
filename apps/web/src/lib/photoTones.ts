import { PHOTO_TONE_GRID } from "@liam-frost/content";

/**
 * A photo's tone grid (Photo.tones) as pixels. The server measures it, so the colours behind a
 * glass bar are known even for a picture from another site, whose pixels the page may not read.
 */
export type TonePixels = { w: number; h: number; data: Uint8ClampedArray };

const CELLS = PHOTO_TONE_GRID * PHOTO_TONE_GRID;
const decoded = new Map<string, TonePixels | null>();

/** The grid as RGBA pixels; null for anything that is not a whole grid. */
export function decodeTones(tones: string | null | undefined): TonePixels | null {
  if (!tones) return null;
  const known = decoded.get(tones);
  if (known !== undefined) return known;
  let pixels: TonePixels | null = null;
  try {
    const bytes = atob(tones);
    if (bytes.length === CELLS * 3) {
      const data = new Uint8ClampedArray(CELLS * 4);
      for (let cell = 0; cell < CELLS; cell += 1) {
        data[cell * 4] = bytes.charCodeAt(cell * 3);
        data[cell * 4 + 1] = bytes.charCodeAt(cell * 3 + 1);
        data[cell * 4 + 2] = bytes.charCodeAt(cell * 3 + 2);
        data[cell * 4 + 3] = 255;
      }
      pixels = { w: PHOTO_TONE_GRID, h: PHOTO_TONE_GRID, data };
    }
  } catch {
    // Not base64.
  }
  decoded.set(tones, pixels);
  return pixels;
}

/** The whole picture as one colour, e.g. for a heavily blurred copy of it. */
export function meanTone(tones: string | null | undefined): string | undefined {
  const pixels = decodeTones(tones);
  if (!pixels) return undefined;
  const sum = [0, 0, 0];
  for (let cell = 0; cell < CELLS; cell += 1)
    for (let channel = 0; channel < 3; channel += 1)
      sum[channel] += pixels.data[cell * 4 + channel];
  const [r, g, b] = sum.map((value) => Math.round(value / CELLS));
  return `rgb(${r}, ${g}, ${b})`;
}
