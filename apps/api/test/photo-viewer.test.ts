import { describe, expect, it } from "vitest";
import type { Photo } from "@liam-frost/content";
import {
  CLICK_SLOP,
  PANEL_GAP,
  SWIPE_DISTANCE,
  ZOOM_STEP,
  clampOffset,
  coverTransform,
  escapeStep,
  fillScale,
  fitScale,
  isClick,
  neighbourIndex,
  nextPhotoView,
  panBy,
  panLimit,
  panelMode,
  presetView,
  previewLayout,
  renderedBox,
  resolveView,
  retargetView,
  scaleRange,
  swipeDirection,
  tapView,
  zoomAt,
  type View
} from "../../web/src/components/photo-viewer/geometry";
import { photoSources } from "../../web/src/components/photo-viewer/sources";

const desktop = { w: 1920, h: 1080 };
const portrait = { w: 559, h: 995 };
const landscape = { w: 6000, h: 4000 };

describe("photo viewer scale", () => {
  it("fits the whole picture and fills the whole canvas", () => {
    expect(fitScale(desktop, portrait)).toBeCloseTo(1080 / 995, 10);
    expect(fillScale(desktop, portrait)).toBeCloseTo(1920 / 559, 10);
    expect(fitScale(desktop, landscape)).toBeCloseTo(0.27, 10);
    expect(fillScale(desktop, landscape)).toBeCloseTo(0.32, 10);
  });

  // The case the old viewer got wrong: a small portrait picture on a wide screen.
  it("fills 1920x1080 with a 559x995 picture and lets it pan 1169px each way", () => {
    const view = presetView("fill", desktop, portrait);
    const box = renderedBox(view, desktop, portrait);
    expect(box.width).toBeCloseTo(1920, 6);
    expect(Math.round(box.height)).toBe(3418);
    expect(box.width).toBeGreaterThanOrEqual(desktop.w - 1e-6);
    expect(box.height).toBeGreaterThanOrEqual(desktop.h);
    const limit = panLimit(view.scale, desktop, portrait);
    expect(limit.x).toBeCloseTo(0, 6);
    expect(Math.round(limit.y)).toBe(1169);
  });

  it("covers the canvas in fill for any shape of picture and canvas", () => {
    const canvases = [desktop, { w: 390, h: 844 }, { w: 844, h: 390 }, { w: 1024, h: 1366 }];
    const images = [portrait, landscape, { w: 800, h: 800 }, { w: 3000, h: 400 }];
    for (const canvas of canvases) {
      for (const image of images) {
        const fill = renderedBox(presetView("fill", canvas, image), canvas, image);
        expect(fill.width).toBeGreaterThanOrEqual(canvas.w - 1e-6);
        expect(fill.height).toBeGreaterThanOrEqual(canvas.h - 1e-6);
        expect(fill.left).toBeLessThanOrEqual(1e-6);
        expect(fill.top).toBeLessThanOrEqual(1e-6);
        const fit = renderedBox(presetView("fit", canvas, image), canvas, image);
        expect(fit.width).toBeLessThanOrEqual(canvas.w + 1e-6);
        expect(fit.height).toBeLessThanOrEqual(canvas.h + 1e-6);
        expect(fit.width / fit.height).toBeCloseTo(image.w / image.h, 6);
      }
    }
  });

  it("shows one image pixel per CSS pixel at 100%", () => {
    expect(presetView("actual", desktop, landscape)).toEqual({
      mode: "actual",
      scale: 1,
      x: 0,
      y: 0
    });
  });

  it("allows zooming from min(1, fit) to max(5, 3 x fill)", () => {
    expect(scaleRange(desktop, landscape)).toEqual({ min: 0.27, max: 5 });
    const small = scaleRange(desktop, portrait);
    expect(small.min).toBe(1);
    expect(small.max).toBeCloseTo((3 * 1920) / 559, 10);
  });

  it("survives a picture without a size", () => {
    expect(Number.isFinite(fitScale(desktop, { w: 0, h: 0 }))).toBe(true);
    expect(Number.isFinite(fillScale({ w: 0, h: 0 }, portrait))).toBe(true);
  });
});

describe("photo viewer pan limits", () => {
  it("keeps a picture smaller than the canvas centred", () => {
    const scale = fitScale(desktop, portrait);
    const offset = clampOffset({ x: 400, y: -300 }, scale, desktop, portrait);
    expect(offset.x).toBeCloseTo(0, 10);
    expect(offset.y).toBeCloseTo(0, 10);
  });

  it("stops a drag at the edge of the picture", () => {
    const fill = presetView("fill", desktop, portrait);
    const limit = panLimit(fill.scale, desktop, portrait);
    const down = panBy(fill, { x: 500, y: 99999 }, desktop, portrait);
    expect(down.x).toBeCloseTo(0, 6);
    expect(down.y).toBeCloseTo(limit.y, 6);
    expect(renderedBox(down, desktop, portrait).top).toBeCloseTo(0, 6);
    const up = panBy(down, { x: 0, y: -99999 }, desktop, portrait);
    expect(up.y).toBeCloseTo(-limit.y, 6);
    const box = renderedBox(up, desktop, portrait);
    expect(box.top + box.height).toBeCloseTo(desktop.h, 6);
    expect(up.mode).toBe("fill");
  });
});

describe("photo viewer zoom", () => {
  it("keeps the point under the pointer still", () => {
    const start: View = { mode: "manual", scale: 0.5, x: 120, y: -80 };
    const anchor = { x: 300, y: -200 };
    const next = zoomAt(start, ZOOM_STEP, anchor, desktop, landscape);
    expect(next.mode).toBe("manual");
    expect(next.scale).toBeCloseTo(0.625, 10);
    // Image coordinates of the anchor, before and after.
    const before = { x: (anchor.x - start.x) / start.scale, y: (anchor.y - start.y) / start.scale };
    const after = { x: (anchor.x - next.x) / next.scale, y: (anchor.y - next.y) / next.scale };
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it("zooms about the centre with the buttons and comes back", () => {
    const fit = presetView("fit", desktop, landscape);
    const inOnce = zoomAt(fit, ZOOM_STEP, { x: 0, y: 0 }, desktop, landscape);
    expect(inOnce.scale).toBeCloseTo(fit.scale * 1.25, 10);
    expect(inOnce.x).toBe(0);
    expect(inOnce.y).toBe(0);
    const back = zoomAt(inOnce, 1 / ZOOM_STEP, { x: 0, y: 0 }, desktop, landscape);
    expect(back.scale).toBeCloseTo(fit.scale, 10);
  });

  it("stays inside the range and inside the pan limits", () => {
    const range = scaleRange(desktop, landscape);
    let view: View = presetView("fit", desktop, landscape);
    for (let i = 0; i < 40; i += 1) view = zoomAt(view, 2, { x: 900, y: 500 }, desktop, landscape);
    expect(view.scale).toBe(range.max);
    const limit = panLimit(view.scale, desktop, landscape);
    expect(Math.abs(view.x)).toBeLessThanOrEqual(limit.x);
    expect(Math.abs(view.y)).toBeLessThanOrEqual(limit.y);
    for (let i = 0; i < 40; i += 1)
      view = zoomAt(view, 0.5, { x: 900, y: 500 }, desktop, landscape);
    expect(view.scale).toBe(range.min);
    expect(view.x).toBeCloseTo(0, 10);
    expect(view.y).toBeCloseTo(0, 10);
  });
});

describe("photo viewer detail state", () => {
  it("enters at fit; a click goes to fill and the next click back to fit", () => {
    const enter = presetView("fit", desktop, portrait);
    const fill = tapView(enter, desktop, portrait);
    expect(fill.mode).toBe("fill");
    expect(fill.scale).toBeCloseTo(1920 / 559, 10);
    const dragged = panBy(fill, { x: 0, y: -700 }, desktop, portrait);
    const fit = tapView(dragged, desktop, portrait);
    expect(fit).toEqual(enter);
  });

  it("returns to fit with a click from 100% or a manual zoom", () => {
    const manual = zoomAt(
      presetView("actual", desktop, landscape),
      1.25,
      { x: 5, y: 5 },
      desktop,
      landscape
    );
    expect(tapView(manual, desktop, landscape).mode).toBe("fit");
    expect(tapView(presetView("actual", desktop, landscape), desktop, landscape).mode).toBe("fit");
  });

  it("carries fill to the next photo, and nothing else", () => {
    const fill = panBy(presetView("fill", desktop, portrait), { x: 0, y: 400 }, desktop, portrait);
    expect(nextPhotoView(fill, desktop, landscape)).toEqual(presetView("fill", desktop, landscape));
    const manual: View = { mode: "manual", scale: 2.2, x: 40, y: 60 };
    expect(nextPhotoView(manual, desktop, portrait)).toEqual(presetView("fit", desktop, portrait));
    expect(nextPhotoView(presetView("actual", desktop, landscape), desktop, portrait).mode).toBe(
      "fit"
    );
  });

  it("recomputes presets when the canvas changes and keeps a manual zoom", () => {
    const phone = { w: 390, h: 844 };
    const turned = { w: 844, h: 390 };
    const fill = resolveView(presetView("fill", phone, landscape), turned, landscape);
    expect(fill.scale).toBeCloseTo(fillScale(turned, landscape), 10);
    const manual: View = { mode: "manual", scale: 1.5, x: 9999, y: 9999 };
    const kept = resolveView(manual, turned, landscape);
    expect(kept.scale).toBe(1.5);
    const limit = panLimit(1.5, turned, landscape);
    expect(kept.x).toBe(limit.x);
    expect(kept.y).toBe(limit.y);
  });

  it("does not move the picture when a larger file replaces the preview", () => {
    const preview = { w: 640, h: 427 };
    const full = { w: 6000, h: 4003 };
    const manual: View = { mode: "manual", scale: 5, x: -200, y: 90 };
    const next = retargetView(manual, desktop, preview, full);
    expect(next.scale * full.w).toBeCloseTo(manual.scale * preview.w, 6);
    expect(next.x).toBeCloseTo(-200, 0);
    const fit = retargetView(presetView("fit", desktop, preview), desktop, preview, full);
    expect(fit.mode).toBe("fit");
    expect(fit.scale).toBeCloseTo(fitScale(desktop, full), 10);
  });
});

describe("photo viewer input rules", () => {
  it("tells a click from a drag at 6px, and never clicks with two fingers", () => {
    expect(isClick(0, false)).toBe(true);
    expect(isClick(CLICK_SLOP, false)).toBe(true);
    expect(isClick(CLICK_SLOP + 0.5, false)).toBe(false);
    expect(isClick(0, true)).toBe(false);
  });

  it("swipes past 45px when the drag is mostly horizontal", () => {
    expect(swipeDirection({ x: -(SWIPE_DISTANCE + 1), y: 10 }, false)).toBe(1);
    expect(swipeDirection({ x: SWIPE_DISTANCE + 1, y: -10 }, false)).toBe(-1);
    expect(swipeDirection({ x: SWIPE_DISTANCE, y: 0 }, false)).toBe(0);
    expect(swipeDirection({ x: 60, y: 90 }, false)).toBe(0);
    expect(swipeDirection({ x: 200, y: 0 }, true)).toBe(0);
  });

  it("wraps around the list and goes nowhere with one photo", () => {
    expect(neighbourIndex(0, -1, 14)).toBe(13);
    expect(neighbourIndex(13, 1, 14)).toBe(0);
    expect(neighbourIndex(4, 1, 14)).toBe(5);
    expect(neighbourIndex(0, 1, 1)).toBe(-1);
    expect(neighbourIndex(-1, 1, 5)).toBe(-1);
  });

  it("takes Escape one step at a time", () => {
    expect(escapeStep({ chrome: false, info: true })).toBe("showChrome");
    expect(escapeStep({ chrome: true, info: true })).toBe("closeInfo");
    expect(escapeStep({ chrome: true, info: false })).toBe("close");
  });
});

describe("photo viewer preview layout", () => {
  const panel = { width: 300, height: 500, top: 0 };
  const base = { immersive: false, info: false, mode: "side" as const, panel };

  it("keeps the photo inside 95vw x 94dvh, centred, with its own shape", () => {
    const viewport = { w: 1440, h: 900 };
    const { photo, panelLeft } = previewLayout({ ...base, viewport, image: landscape });
    expect(panelLeft).toBeNull();
    expect(photo.height).toBeCloseTo(846, 6);
    expect(photo.width / photo.height).toBeCloseTo(1.5, 6);
    expect(photo.left).toBeCloseTo((1440 - photo.width) / 2, 6);
    expect(photo.top).toBeCloseTo(27, 6);
  });

  it("never enlarges a small picture", () => {
    const { photo } = previewLayout({ ...base, viewport: desktop, image: { w: 400, h: 300 } });
    expect(photo.width).toBe(400);
    expect(photo.height).toBe(300);
  });

  it("centres photo and side panel as one group", () => {
    const viewport = { w: 1440, h: 900 };
    for (const image of [landscape, portrait]) {
      const { photo, panelLeft } = previewLayout({ ...base, info: true, viewport, image });
      expect(panelLeft).toBeCloseTo(photo.left + photo.width + PANEL_GAP, 6);
      const right = (panelLeft as number) + panel.width;
      expect(photo.left).toBeCloseTo(viewport.w - right, 6);
      expect(photo.width).toBeLessThanOrEqual(viewport.w * 0.95 - 330 + 1e-6);
      expect(photo.height).toBeLessThanOrEqual(viewport.h * 0.94 + 1e-6);
      expect(photo.width / photo.height).toBeCloseTo(image.w / image.h, 6);
    }
  });

  it("puts the photo above a sheet on a phone", () => {
    const viewport = { w: 390, h: 844 };
    const sheet = { width: 359, height: 380, top: 380 };
    const { photo, panelLeft } = previewLayout({
      ...base,
      info: true,
      mode: "sheet",
      panel: sheet,
      viewport,
      image: portrait
    });
    expect(panelLeft).toBeNull();
    expect(photo.top + photo.height).toBeLessThanOrEqual(sheet.top);
    expect(photo.left).toBeCloseTo((390 - photo.width) / 2, 6);
    expect(photo.width / photo.height).toBeCloseTo(559 / 995, 6);
  });

  it("uses the whole screen when the controls are hidden", () => {
    const { photo } = previewLayout({
      ...base,
      immersive: true,
      viewport: { w: 1440, h: 900 },
      image: landscape
    });
    expect(photo.height).toBeCloseTo(900, 6);
    expect(photo.top).toBeCloseTo(0, 6);
  });

  it("chooses a side panel on wide screens and a sheet on narrow or upright ones", () => {
    expect(panelMode({ w: 1440, h: 900 })).toBe("side");
    expect(panelMode({ w: 390, h: 844 })).toBe("sheet");
    expect(panelMode({ w: 800, h: 600 })).toBe("sheet");
    expect(panelMode({ w: 1024, h: 1366 })).toBe("sheet");
    expect(panelMode({ w: 1366, h: 1024 })).toBe("side");
    expect(panelMode({ w: 844, h: 390 })).toBe("side");
  });
});

describe("photo viewer shared-element transition", () => {
  it("covers the thumbnail with the photo and crops the overflow", () => {
    const thumb = { left: 100, top: 200, width: 300, height: 300 };
    const target = { left: 85, top: 27, width: 1270, height: 846 };
    const cover = coverTransform(thumb, target);
    expect(cover.scale).toBeCloseTo(300 / 846, 10);
    const width = target.width * cover.scale;
    const height = target.height * cover.scale;
    expect(height).toBeCloseTo(300, 6);
    // Centred on the thumbnail.
    expect(target.left + cover.x + width / 2).toBeCloseTo(250, 6);
    expect(target.top + cover.y + height / 2).toBeCloseTo(350, 6);
    expect(cover.clip.top).toBeCloseTo(0, 6);
    expect(cover.clip.left).toBeCloseTo((width - 300) / 2 / cover.scale, 6);
    expect(cover.clip.right).toBeCloseTo(cover.clip.left, 6);
  });
});

describe("photo viewer files", () => {
  const photo = (extra: Partial<Photo>): Photo =>
    ({
      id: "p",
      title: "P",
      date: "2024-01-01",
      src: "/uploads/p.jpg",
      width: 6000,
      height: 4000,
      ...extra
    }) as Photo;

  it("picks a small preview, a screen-sized file and the largest for detail", () => {
    const variants = [
      { url: "/uploads/p-640.jpg", width: 640, height: 427 },
      { url: "/uploads/p-1600.jpg", width: 1600, height: 1067 },
      { url: "/uploads/p-2560.jpg", width: 2560, height: 1707 }
    ];
    const sources = photoSources(photo({ variants } as Partial<Photo>), 1440);
    expect(sources.preview.url).toBe("/uploads/p-640.jpg");
    expect(sources.display.url).toBe("/uploads/p-1600.jpg");
    expect(sources.detail.map((file) => file.url)).toEqual([
      "/uploads/p-2560.jpg",
      "/uploads/p-1600.jpg",
      "/uploads/p-640.jpg"
    ]);
    // 2560 of 6000: the best public file, not the original.
    expect(sources.detailIsOriginal).toBe(false);
  });

  it("uses a plain URL as it is", () => {
    const sources = photoSources(photo({}), 1440);
    expect(sources.preview.url).toBe("/uploads/p.jpg");
    expect(sources.detail).toHaveLength(1);
    expect(sources.detailIsOriginal).toBe(true);
  });

  it("addresses Flickr sizes no larger than the photo", () => {
    const src = "https://live.staticflickr.com/65535/53000000000_abcdef1234_b.jpg";
    const sources = photoSources(photo({ src, width: 1600, height: 1067 }), 1440);
    expect(sources.preview.url).not.toBe(sources.detail[0].url);
    for (const file of sources.detail) {
      expect(Math.max(file.size.w, file.size.h)).toBeLessThanOrEqual(1600);
      expect(file.size.w / file.size.h).toBeCloseTo(1.5, 1);
    }
  });
});
