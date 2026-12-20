/**
 * The photo viewer's arithmetic, free of the DOM so it can be tested (apps/api/test/photo-viewer.test.ts).
 *
 * Detail view (level 3): `image` is the size of the picture in image pixels, `canvas` the size of the
 * whole viewer in CSS pixels. Offsets are CSS pixels from the canvas centre. `scale` is CSS pixels
 * per image pixel, so 1 is "actual pixels".
 */
export type Size = { w: number; h: number };
export type Point = { x: number; y: number };
export type Box = { left: number; top: number; width: number; height: number };

/** fit and fill are presets that follow the canvas; actual is 100%; manual is whatever the visitor set. */
export type ZoomMode = "fit" | "fill" | "actual" | "manual";
export type View = { mode: ZoomMode; scale: number; x: number; y: number };

/** One step of the + and − buttons. */
export const ZOOM_STEP = 1.25;
/** Pointer travel in CSS pixels after which a press is a drag, not a click. */
export const CLICK_SLOP = 6;
/** Horizontal travel that turns a drag into "previous / next photo". */
export const SWIPE_DISTANCE = 45;

function positive(n: number) {
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** The whole picture inside the canvas. A small picture is enlarged until one side touches. */
export function fitScale(canvas: Size, image: Size) {
  return Math.min(positive(canvas.w) / positive(image.w), positive(canvas.h) / positive(image.h));
}

/** The canvas covered on both sides; the longer side of the picture is cropped. */
export function fillScale(canvas: Size, image: Size) {
  return Math.max(positive(canvas.w) / positive(image.w), positive(canvas.h) / positive(image.h));
}

export function scaleRange(canvas: Size, image: Size) {
  return {
    min: Math.min(1, fitScale(canvas, image)),
    max: Math.max(5, 3 * fillScale(canvas, image))
  };
}

/** How far the picture may move from the centre before an edge would come into the canvas. */
export function panLimit(scale: number, canvas: Size, image: Size): Point {
  return {
    x: Math.max(0, (image.w * scale - canvas.w) / 2),
    y: Math.max(0, (image.h * scale - canvas.h) / 2)
  };
}

export function clampOffset(offset: Point, scale: number, canvas: Size, image: Size): Point {
  const limit = panLimit(scale, canvas, image);
  return { x: clamp(offset.x, -limit.x, limit.x), y: clamp(offset.y, -limit.y, limit.y) };
}

function presetScale(mode: ZoomMode, canvas: Size, image: Size, current: number) {
  if (mode === "fit") return fitScale(canvas, image);
  if (mode === "fill") return fillScale(canvas, image);
  if (mode === "actual") return 1;
  const range = scaleRange(canvas, image);
  return clamp(current, range.min, range.max);
}

/** A preset, centred. */
export function presetView(mode: Exclude<ZoomMode, "manual">, canvas: Size, image: Size): View {
  return { mode, scale: presetScale(mode, canvas, image, 1), x: 0, y: 0 };
}

/**
 * The same view after the canvas changed (window resize, fullscreen, rotation): a preset takes its
 * new scale, a manual zoom keeps its own, and the offset is brought back inside the limits.
 */
export function resolveView(view: View, canvas: Size, image: Size): View {
  const scale = presetScale(view.mode, canvas, image, view.scale);
  return { mode: view.mode, scale, ...clampOffset(view, scale, canvas, image) };
}

/**
 * Zoom by `factor`, keeping the picture under `anchor` (CSS pixels from the canvas centre) still:
 * with p the anchor, t the old offset and r the ratio of new to old scale, the new offset is
 * p + (t − p) × r.
 */
export function zoomAt(view: View, factor: number, anchor: Point, canvas: Size, image: Size): View {
  const range = scaleRange(canvas, image);
  const scale = clamp(view.scale * factor, range.min, range.max);
  const r = scale / view.scale;
  const offset = {
    x: anchor.x + (view.x - anchor.x) * r,
    y: anchor.y + (view.y - anchor.y) * r
  };
  return { mode: "manual", scale, ...clampOffset(offset, scale, canvas, image) };
}

/** Drag. The mode stays: a filled picture that was moved is still "fill". */
export function panBy(view: View, delta: Point, canvas: Size, image: Size): View {
  return {
    ...view,
    ...clampOffset({ x: view.x + delta.x, y: view.y + delta.y }, view.scale, canvas, image)
  };
}

/** A click on the picture: fit → fill → fit. From 100% or a manual zoom it goes back to fit. */
export function tapView(view: View, canvas: Size, image: Size): View {
  return presetView(view.mode === "fit" ? "fill" : "fit", canvas, image);
}

/** Another photo in the detail view: fill stays fill, anything else starts over at fit. */
export function nextPhotoView(view: View, canvas: Size, image: Size): View {
  return presetView(view.mode === "fill" ? "fill" : "fit", canvas, image);
}

/**
 * The picture got its real size (a larger file replaced the preview, or a fallback was used). What is
 * on screen must not move: a manual zoom keeps its rendered size, and every mode keeps the same
 * point of the picture at the canvas centre.
 */
export function retargetView(view: View, canvas: Size, from: Size, to: Size): View {
  const before = { w: positive(from.w) * view.scale, h: positive(from.h) * view.scale };
  const scale =
    view.mode === "manual"
      ? presetScale("manual", canvas, to, (view.scale * positive(from.w)) / positive(to.w))
      : presetScale(view.mode, canvas, to, view.scale);
  const offset = {
    x: (view.x / before.w) * positive(to.w) * scale,
    y: (view.y / before.h) * positive(to.h) * scale
  };
  return { mode: view.mode, scale, ...clampOffset(offset, scale, canvas, to) };
}

/** Where the picture is drawn, in canvas coordinates from the top left corner. */
export function renderedBox(view: View, canvas: Size, image: Size): Box {
  const width = image.w * view.scale;
  const height = image.h * view.scale;
  return {
    left: canvas.w / 2 + view.x - width / 2,
    top: canvas.h / 2 + view.y - height / 2,
    width,
    height
  };
}

/** Whether a finished press is a click: it stayed in place and no second finger ever joined it. */
export function isClick(travel: number, multiTouch: boolean) {
  return !multiTouch && travel <= CLICK_SLOP;
}

/** -1 for the previous photo, 1 for the next, 0 when the drag was not a horizontal swipe. */
export function swipeDirection(delta: Point, multiTouch: boolean): -1 | 0 | 1 {
  if (multiTouch) return 0;
  if (Math.abs(delta.x) <= SWIPE_DISTANCE || Math.abs(delta.x) <= Math.abs(delta.y)) return 0;
  return delta.x < 0 ? 1 : -1;
}

/** Wrap-around neighbour in a list of `count` photos; with one photo there is nowhere to go. */
export function neighbourIndex(index: number, step: -1 | 1, count: number) {
  if (count < 2 || index < 0) return -1;
  return (index + step + count) % count;
}

/** Escape in the preview takes one step back at a time. */
export function escapeStep(state: { chrome: boolean; info: boolean }) {
  if (!state.chrome) return "showChrome" as const;
  if (state.info) return "closeInfo" as const;
  return "close" as const;
}

/* ---- Preview (level 2) layout ---- */

export type PanelMode = "side" | "sheet";

/** Space between the photo and the side panel. */
export const PANEL_GAP = 30;
const SHEET_GAP = 12;

/**
 * Where the information panel goes: beside the photo, or a sheet above the bottom bar on narrow and
 * upright screens. A short landscape phone keeps the side panel, which scrolls inside.
 */
export function panelMode(viewport: Size): PanelMode {
  const upright = viewport.w <= viewport.h;
  if (upright) return "sheet";
  if (viewport.h <= 520) return viewport.w >= 560 ? "side" : "sheet";
  return viewport.w <= 800 ? "sheet" : "side";
}

function fitInside(aspect: number, maxW: number, maxH: number): Size {
  const a = positive(aspect);
  let w = Math.max(0, maxW);
  let h = w / a;
  if (h > maxH) {
    h = Math.max(0, maxH);
    w = h * a;
  }
  return { w, h };
}

export type PreviewLayout = {
  photo: Box;
  /** Left edge of the side panel; null for a sheet (placed by CSS) or when the panel is closed. */
  panelLeft: number | null;
};

/**
 * The photo's box in the preview. It is never enlarged past its own pixels, never cropped and never
 * stretched. With the side panel open, photo and panel are centred together so the panel stays next
 * to the photo; with a sheet, the photo takes the room above it.
 */
export function previewLayout(input: {
  viewport: Size;
  image: Size;
  /** Controls hidden: the photo alone, edge to edge. */
  immersive: boolean;
  info: boolean;
  mode: PanelMode;
  /** The panel as laid out: its size, and for a sheet its top edge. */
  panel: { width: number; height: number; top: number };
  safeTop?: number;
}): PreviewLayout {
  const { viewport, image, immersive, info, mode, panel } = input;
  const aspect = positive(image.w) / positive(image.h);
  const W = viewport.w;
  const H = viewport.h;
  const cap = (size: Size): Size =>
    size.w > image.w && image.w > 0 ? { w: image.w, h: image.w / aspect } : size;
  const centred = (size: Size, areaTop = 0, areaHeight = H): PreviewLayout => ({
    photo: {
      left: (W - size.w) / 2,
      top: areaTop + (areaHeight - size.h) / 2,
      width: size.w,
      height: size.h
    },
    panelLeft: null
  });

  if (immersive) return centred(cap(fitInside(aspect, W, H)));
  const maxW = W * 0.95;
  const maxH = H * 0.94;
  if (!info) return centred(cap(fitInside(aspect, maxW, maxH)));

  if (mode === "side") {
    const reserved = panel.width + PANEL_GAP;
    const size = cap(fitInside(aspect, Math.max(maxW - reserved, 0), maxH));
    const left = (W - (size.w + reserved)) / 2;
    return {
      photo: { left, top: (H - size.h) / 2, width: size.w, height: size.h },
      panelLeft: left + size.w + PANEL_GAP
    };
  }

  const top = Math.max(H * 0.03, input.safeTop ?? 0);
  // A very tall sheet must still leave a usable photo; then the sheet overlaps its lower edge.
  const room = Math.max(panel.top - SHEET_GAP - top, H * 0.25);
  return centred(cap(fitInside(aspect, maxW, Math.min(room, maxH))), top, room);
}

/* ---- Shared-element transitions ---- */

export type CoverTransform = {
  /** translate(x, y) scale(scale) with origin top left maps the box `to` onto `from`, covering it. */
  x: number;
  y: number;
  scale: number;
  /** Insets, in `to`'s own pixels, that crop the covering box down to `from`. */
  clip: { top: number; right: number; bottom: number; left: number };
};

/**
 * The transform that makes the box `to` look like the box `from` without ever stretching the
 * picture: one scale for both axes (cover), plus the crop a thumbnail of another shape needs.
 */
export function coverTransform(from: Box, to: Box): CoverTransform {
  const scale = Math.max(from.width / positive(to.width), from.height / positive(to.height));
  const width = to.width * scale;
  const height = to.height * scale;
  const x = from.left + (from.width - width) / 2 - to.left;
  const y = from.top + (from.height - height) / 2 - to.top;
  const cropX = Math.max(0, (width - from.width) / 2 / scale);
  const cropY = Math.max(0, (height - from.height) / 2 / scale);
  return { x, y, scale, clip: { top: cropY, right: cropX, bottom: cropY, left: cropX } };
}
