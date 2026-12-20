import { useEffect, type RefObject } from "react";

import {
  luminance,
  over,
  parseColor,
  pickTone,
  sameTone,
  type Ink,
  type Rgba,
  type Sample,
  type Tone,
  type ToneLook
} from "./backdropTone";

type Variant = "regular" | "clear" | "opaque";

/** Sample points across the bar: columns by rows. */
const COLUMNS = 6;
const ROWS = 2;
/** Two looks are at least this far apart. */
const BUSY_MS = 110;
/** While the page moves, wait until it has been still this long before looking. */
const SETTLE_MS = 180;
/** A long, unbroken, slow scroll still gets a look this often, so the bar is not left unreadable. */
const MOVING_MS = 1600;
/** Faster than this (px/s) the page is being flung: nothing is read until it slows down. */
const FLING_SPEED = 1200;
/** A look is kept at least this long, so a busy page cannot make the bar flash. */
const DWELL_MS = 700;
/** A little longer than the glide in navigation.css (340ms). */
const GLIDE_MS = 400;
/** Nothing told us the backdrop changed (a slideshow, a video poster): look again now and then. */
const IDLE_MS = 1500;
/** Pictures are read from a copy this small; a sample is the average of a patch, not one pixel. */
const PIXELS_EDGE = 40;

const TRANSPARENT: Rgba = { r: 0, g: 0, b: 0, a: 0 };

/* ---- Reading pictures ---- */

type Pixels = { w: number; h: number; data: Uint8ClampedArray };
type Reading = { src: string; pixels: Pixels | "pending" | "unreadable" };
const readings = new WeakMap<Element, Reading>();

function rasterize(source: CanvasImageSource, w: number, h: number): Pixels | null {
  const scale = Math.min(1, PIXELS_EDGE / Math.max(w, h, 1));
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(source, 0, 0, width, height);
    return { w: width, h: height, data: context.getImageData(0, 0, width, height).data };
  } catch {
    // Another site's image without permission to read it.
    return null;
  }
}

/** The pixels of an <img>, read once per file. A file the page may not read is asked for again with CORS. */
function pixelsOf(image: HTMLImageElement, changed: () => void): Pixels | "pending" | "unreadable" {
  const src = image.currentSrc || image.src;
  const known = readings.get(image);
  if (known && known.src === src) return known.pixels;
  const direct = rasterize(image, image.naturalWidth, image.naturalHeight);
  if (direct) {
    readings.set(image, { src, pixels: direct });
    return direct;
  }
  const reading: Reading = { src, pixels: "pending" };
  readings.set(image, reading);
  const copy = new Image();
  copy.crossOrigin = "anonymous";
  copy.decoding = "async";
  copy.onload = () => {
    reading.pixels = rasterize(copy, copy.naturalWidth, copy.naturalHeight) ?? "unreadable";
    changed();
  };
  copy.onerror = () => {
    reading.pixels = "unreadable";
    changed();
  };
  copy.src = src;
  return "pending";
}

/** The colour of a picture at a viewport point; "outside" where object-fit leaves the box empty. */
function pictureAt(
  image: HTMLImageElement,
  x: number,
  y: number,
  changed: () => void
): Sample | "outside" {
  if (!image.complete || !image.naturalWidth) return "outside";
  const box = image.getBoundingClientRect();
  if (!box.width || !box.height) return "outside";
  const fit = getComputedStyle(image).objectFit;
  let width = box.width;
  let height = box.height;
  if (fit === "cover" || fit === "contain" || fit === "scale-down" || fit === "none") {
    const sx = box.width / image.naturalWidth;
    const sy = box.height / image.naturalHeight;
    let scale = fit === "cover" ? Math.max(sx, sy) : Math.min(sx, sy);
    if (fit === "none") scale = 1;
    if (fit === "scale-down") scale = Math.min(1, scale);
    width = image.naturalWidth * scale;
    height = image.naturalHeight * scale;
  }
  // object-position is taken as centred, which is what the site uses.
  const u = (x - box.left - (box.width - width) / 2) / width;
  const v = (y - box.top - (box.height - height) / 2) / height;
  if (u < 0 || u > 1 || v < 0 || v > 1) return "outside";
  const pixels = pixelsOf(image, changed);
  if (pixels === "pending" || pixels === "unreadable") return null;
  const px = Math.min(pixels.w - 1, Math.floor(u * pixels.w));
  const py = Math.min(pixels.h - 1, Math.floor(v * pixels.h));
  const i = (py * pixels.w + px) * 4;
  return {
    r: pixels.data[i],
    g: pixels.data[i + 1],
    b: pixels.data[i + 2],
    a: pixels.data[i + 3] / 255
  };
}

/* ---- Reading the page ---- */

const COLOR_IN_GRADIENT = /(?:rgba?|color)\([^)]*\)/g;

/** What an element paints behind its content: its colour, or roughly the middle of its gradient. */
function paintOf(element: Element, cache: Map<Element, Sample | "none">): Sample | "none" {
  const cached = cache.get(element);
  if (cached !== undefined) return cached;
  let paint: Sample | "none" = "none";
  const declared = element instanceof HTMLElement ? parseColor(element.dataset.backdrop) : null;
  if (declared) paint = declared;
  else {
    const style = getComputedStyle(element);
    const color = parseColor(style.backgroundColor) ?? TRANSPARENT;
    const image = style.backgroundImage;
    if (image && image !== "none") {
      if (image.includes("url(")) paint = null;
      else {
        const stops = (image.match(COLOR_IN_GRADIENT) ?? [])
          .map(parseColor)
          .filter((c) => c !== null);
        if (stops.length) {
          const sum = stops.reduce(
            (a, c) => ({
              r: a.r + c.r * c.a,
              g: a.g + c.g * c.a,
              b: a.b + c.b * c.a,
              a: a.a + c.a
            }),
            { r: 0, g: 0, b: 0, a: 0 }
          );
          const mean: Rgba = sum.a
            ? { r: sum.r / sum.a, g: sum.g / sum.a, b: sum.b / sum.a, a: sum.a / stops.length }
            : TRANSPARENT;
          paint = over(mean, color);
        } else paint = color.a > 0 ? color : "none";
      }
    } else if (color.a > 0) paint = color;
  }
  cache.set(element, paint);
  return paint;
}

/** The colour behind `bar` at a viewport point: everything under it, top to bottom, until opaque. */
function colourBehind(
  bar: Element,
  x: number,
  y: number,
  ground: Rgba,
  cache: Map<Element, Sample | "none">,
  untouchable: HTMLImageElement[],
  changed: () => void
): Sample {
  const stack = document.elementsFromPoint(x, y);
  // Only what lies under the bar: drop the bar itself and whatever is drawn above it.
  let from = 0;
  stack.forEach((element, index) => {
    if (bar.contains(element)) from = index + 1;
  });
  // A picture that takes no pointer events is not in the stack: it goes in just above the nearest
  // ancestor that is.
  for (const image of untouchable) {
    const box = image.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    const parent = stack.findIndex((element) => element.contains(image));
    if (parent >= from) stack.splice(parent, 0, image);
  }
  const layers: Rgba[] = [];
  let closed = false;
  for (const element of stack.slice(from)) {
    let paint: Sample | "none" | "outside";
    if (element instanceof HTMLImageElement) {
      paint = pictureAt(element, x, y, changed);
      if (paint === "outside") paint = paintOf(element, cache);
    } else if (element instanceof HTMLVideoElement || element instanceof HTMLCanvasElement) {
      paint = null;
    } else paint = paintOf(element, cache);
    if (paint === "none") continue;
    if (paint === null) return null;
    layers.push(paint);
    if (paint.a >= 0.98) {
      closed = true;
      break;
    }
  }
  if (!closed) layers.push(ground);
  return layers.reduceRight<Rgba>((under, layer) => over(layer, under), { ...ground, a: 1 });
}

/* ---- The hook ---- */

const PROBES: Tone[] = [
  { ink: "light", veil: false },
  { ink: "dark", veil: false },
  { ink: "light", veil: true },
  { ink: "dark", veil: true }
];
const WASH_PROPERTY: Record<Variant, string> = {
  clear: "backgroundColor",
  regular: "borderTopColor",
  opaque: "borderBottomColor"
};

/**
 * Keeps the marks of a glass bar readable: looks at what is behind it and sets `data-ink` and
 * `data-veil` on `root` when the ink its theme gives it would be lost (tokens and the glide between
 * them: navigation.css). Without those attributes the bar is as its theme makes it.
 */
export function useBackdropTone(
  root: RefObject<HTMLElement | null>,
  { variant, enabled = true }: { variant: Variant; enabled?: boolean }
) {
  useEffect(() => {
    const element = root.current;
    if (!element || !enabled) return;

    // Hidden children that carry each tone's tokens, so its colours can be read without showing it.
    const probes = PROBES.map((tone) => {
      const probe = document.createElement("i");
      probe.className = "toneProbe";
      probe.hidden = true;
      probe.dataset.ink = tone.ink;
      if (tone.veil) probe.dataset.veil = "";
      element.append(probe);
      return { tone, probe };
    });
    const lookOf = (tone: Tone): ToneLook => {
      const probe = probes.find((entry) => sameTone(entry.tone, tone))?.probe;
      const style = probe ? getComputedStyle(probe) : null;
      const read = (name: string) =>
        parseColor(style ? (style as unknown as Record<string, string>)[name] : null);
      return {
        ink:
          read("color") ??
          (tone.ink === "light" ? { r: 235, g: 225, b: 208, a: 1 } : { r: 33, g: 52, b: 72, a: 1 }),
        wash: read(WASH_PROPERTY[variant]) ?? TRANSPARENT
      };
    };

    let current: Tone | null = null; // null: as the theme makes it
    let changedAt = 0;
    let frame = 0;
    let timer = 0;
    let lastRun = 0;
    let stopped = false;

    let moving = 0;
    const apply = (tone: Tone, base: Ink, glide = false) => {
      if (glide) {
        // Only for the length of the change: hover and theme changes keep their own timing.
        element.dataset.toneMoving = "";
        window.clearTimeout(moving);
        moving = window.setTimeout(() => delete element.dataset.toneMoving, GLIDE_MS);
      }
      const plain = tone.ink === base && !tone.veil;
      if (plain) delete element.dataset.ink;
      else element.dataset.ink = tone.ink;
      if (tone.veil) element.dataset.veil = "";
      else delete element.dataset.veil;
    };

    const evaluate = () => {
      frame = 0;
      if (stopped) return;
      lastRun = performance.now();
      const surface = element.querySelector("[data-slot=tab-bar-list]") ?? element;
      const box = surface.getBoundingClientRect();
      if (box.width < 8 || box.height < 8 || document.hidden) return;
      if (element.checkVisibility && !element.checkVisibility({ visibilityProperty: true })) return;

      const scope = element.parentElement ?? document.body;
      const inherited = parseColor(getComputedStyle(scope).getPropertyValue("--ios-secondary"));
      const scopeInk = parseColor(getComputedStyle(scope).color);
      const base: Ink =
        luminance({ ...(inherited ?? scopeInk ?? { r: 255, g: 255, b: 255, a: 1 }), a: 1 }) > 0.3
          ? "light"
          : "dark";
      const ground = parseColor(getComputedStyle(document.body).backgroundColor) ?? {
        r: 20,
        g: 30,
        b: 40,
        a: 1
      };

      const cache = new Map<Element, Sample | "none">();
      const untouchable = [...document.images].filter((image) => {
        if (!image.complete || !image.naturalWidth || element.contains(image)) return false;
        const at = image.getBoundingClientRect();
        if (
          at.right < box.left ||
          at.left > box.right ||
          at.bottom < box.top ||
          at.top > box.bottom
        )
          return false;
        const style = getComputedStyle(image);
        return (
          style.pointerEvents === "none" && style.visibility !== "hidden" && +style.opacity > 0.5
        );
      });
      const samples: Sample[] = [];
      for (let row = 0; row < ROWS; row += 1) {
        for (let column = 0; column < COLUMNS; column += 1) {
          const x = box.left + (box.width * (column + 0.5)) / COLUMNS;
          const y = box.top + (box.height * (row + 0.5)) / ROWS;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          samples.push(
            colourBehind(element, x, y, { ...ground, a: 1 }, cache, untouchable, schedule)
          );
        }
      }
      const plain: Tone = { ink: base, veil: false };
      const shown = current ?? plain;
      const next = pickTone({ base, current: shown, samples, look: lookOf });
      if (sameTone(next, shown)) {
        // The theme changed under a bar that was already switched: keep the attributes true to it.
        apply(next, base);
        return;
      }
      const wait = changedAt + DWELL_MS - performance.now();
      if (wait > 0) {
        window.clearTimeout(timer);
        timer = window.setTimeout(schedule, wait);
        return;
      }
      changedAt = performance.now();
      current = sameTone(next, plain) ? null : next;
      apply(next, base, true);
    };

    function schedule() {
      // While the page moves, `later` decides when to look.
      if (stopped || frame || movingSince) return;
      const since = performance.now() - lastRun;
      if (since < BUSY_MS) {
        window.clearTimeout(timer);
        timer = window.setTimeout(schedule, BUSY_MS - since);
        return;
      }
      frame = requestAnimationFrame(evaluate);
    }
    /**
     * Movement (scrolling, animations): look once it has settled, not on the way. Sampling during a
     * fling costs frames and makes the bar change with every block that passes under it.
     */
    let settle = 0;
    let movingSince = 0;
    let seenAt = 0;
    let seenY = 0;
    const later = () => {
      const now = performance.now();
      movingSince ||= now;
      if (now - seenAt >= 50) {
        const speed = (Math.abs(window.scrollY - seenY) * 1000) / (now - seenAt);
        if (seenAt && speed > FLING_SPEED) movingSince = now;
        seenAt = now;
        seenY = window.scrollY;
      }
      window.clearTimeout(settle);
      settle = window.setTimeout(
        () => {
          movingSince = 0;
          schedule();
        },
        Math.max(0, Math.min(SETTLE_MS, movingSince + MOVING_MS - now))
      );
    };
    /** A single change (a resize, a theme): now, and once more when it has settled. */
    const soon = () => {
      schedule();
      later();
    };

    const passive = { passive: true, capture: true } as const;
    const windowEvents = ["resize", "pointerup", "keyup"] as const;
    const documentEvents = ["visibilitychange"] as const;
    const windowMotion = ["scroll", "wheel"] as const;
    const documentMotion = ["load", "transitionend", "animationend"] as const;
    for (const type of windowEvents) window.addEventListener(type, soon, passive);
    for (const type of documentEvents) document.addEventListener(type, soon, passive);
    for (const type of windowMotion) window.addEventListener(type, later, passive);
    for (const type of documentMotion) document.addEventListener(type, later, passive);
    const themes = new MutationObserver(soon);
    themes.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette", "data-perf-filters"]
    });
    const scheme = matchMedia("(prefers-color-scheme: light)");
    scheme.addEventListener("change", soon);
    const sizes = new ResizeObserver(soon);
    sizes.observe(element);
    const idle = window.setInterval(schedule, IDLE_MS);
    soon();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.clearTimeout(settle);
      window.clearTimeout(moving);
      window.clearInterval(idle);
      for (const type of windowEvents) window.removeEventListener(type, soon, passive);
      for (const type of documentEvents) document.removeEventListener(type, soon, passive);
      for (const type of windowMotion) window.removeEventListener(type, later, passive);
      for (const type of documentMotion) document.removeEventListener(type, later, passive);
      themes.disconnect();
      scheme.removeEventListener("change", soon);
      sizes.disconnect();
      for (const { probe } of probes) probe.remove();
      delete element.dataset.ink;
      delete element.dataset.veil;
      delete element.dataset.toneMoving;
    };
  }, [root, variant, enabled]);
}
