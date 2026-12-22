import { getPhotoField, type Photo } from "@liam-frost/content";
import { DEFAULT_SITE_SETTINGS } from "@liam-frost/shared";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Info,
  Maximize,
  Minus,
  Plus,
  X
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";
import { createPortal } from "react-dom";

import { useSiteSettings } from "../../data/useSiteSettings";
import { prefetchImage } from "../../images/prefetch";
import { meanTone } from "../../lib/photoTones";
import { useI18n } from "../../lib/i18n";
import { lockViewport } from "../../lib/useScrollLock";
import { GlassSurface, LiquidGlass } from "../../vendor/cupertinocn/liquid-glass";
import { useBackdropTone } from "../../lib/useBackdropTone";
import GlassBar, { type GlassBarItem } from "./GlassBar";
import {
  coverTransform,
  escapeStep,
  fitScale,
  isClick,
  neighbourIndex,
  nextPhotoView,
  panBy,
  panelMode,
  presetView,
  previewLayout,
  resolveView,
  retargetView,
  swipeDirection,
  tapView,
  zoomAt,
  ZOOM_STEP,
  type Box,
  type Point,
  type Size,
  type View,
  type ZoomMode
} from "./geometry";
import ScrollArea from "../ui/ScrollArea";
import PhotoInfo from "./PhotoInfo";
import PhotoSlide, { type SlideStatus } from "./PhotoSlide";
import { decodeImage, photoSources, screenEdge, type PhotoSources } from "./sources";
import "./photo-viewer.css";

type Props = {
  /** The photos that can be browsed, in the order of the page (its filter and sort applied). */
  photos: Photo[];
  /** The photo on screen; it is one of `photos`. */
  photoId: string;
  onNavigate: (id: string) => void;
  onClose: () => void;
  /** The thumbnail of a photo in the page behind, when it is there. */
  getOrigin?: (id: string) => HTMLElement | null;
};

type Level = 2 | 3;
type Timing = { duration: number; easing: string };

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const OPEN: Timing = { duration: 420, easing: EASE };
const PANEL: Timing = { duration: 420, easing: EASE };
const LEVEL: Timing = { duration: 280, easing: "ease-out" };
const CLOSE: Timing = { duration: 360, easing: EASE };
const BAR_MS = 400;
const PRESET_MS = 200;
/** The detail view's controls fade after this long without input. */
const IDLE_MS = 2400;
/** A photo that is not decoded by then is shown anyway, with its placeholder. */
const SWAP_WAIT_MS = 350;
const LEAVE_MS = 240;
const PREVIEW_RADIUS = 14;

function motionAllowed() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function boxOf(rect: DOMRect): Box {
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

/** A thumbnail's box, when enough of it is on screen to fly to or from. */
function originBox(element: HTMLElement | null | undefined): (Box & { radius: number }) | null {
  if (!element?.isConnected) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return null;
  if (rect.bottom < 0 || rect.top > window.innerHeight) return null;
  if (rect.right < 0 || rect.left > window.innerWidth) return null;
  const card = element.closest<HTMLElement>(".photoCard") ?? element;
  return { ...boxOf(rect), radius: parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0 };
}

/**
 * Moves the frame, laid out at `box`, from looking like `from` to looking like `to`. One scale for
 * both axes, so the picture is never stretched; a box of another shape is reached by cropping.
 */
function animateFrame(
  frame: HTMLElement,
  box: Box,
  from: Box & { radius: number },
  to: Box & { radius: number },
  timing: Timing,
  hold = false
) {
  const keyframe = (target: Box & { radius: number }): Keyframe => {
    const t = coverTransform(target, box);
    const radius = `${(target.radius / t.scale).toFixed(2)}px`;
    const { top, right, bottom, left } = t.clip;
    return {
      transform: `translate(${t.x.toFixed(2)}px, ${t.y.toFixed(2)}px) scale(${t.scale.toFixed(5)})`,
      borderRadius: radius,
      clipPath: `inset(${top.toFixed(2)}px ${right.toFixed(2)}px ${bottom.toFixed(2)}px ${left.toFixed(2)}px round ${radius})`
    };
  };
  for (const animation of frame.getAnimations()) animation.cancel();
  return frame.animate([keyframe(from), keyframe(to)], {
    ...timing,
    fill: hold ? "forwards" : "none"
  });
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/**
 * The photo viewer: one layer over the whole window, two levels in it.
 *
 * Preview (level 2): the photo whole and centred on light taken from itself, a glass bar, and the
 * information panel on request. Detail (level 3): a near-black canvas where the same picture is
 * zoomed and panned, optionally in the browser's fullscreen. The page behind is level 1.
 */
export default function PhotoViewer({ photos, photoId, onNavigate, onClose, getOrigin }: Props) {
  const { lang, t } = useI18n();
  const settings = useSiteSettings();
  const navigation = settings?.navigation ?? DEFAULT_SITE_SETTINGS.navigation;
  const titleId = useId();

  const found = photos.findIndex((p) => p.id === photoId);
  const index = Math.max(0, found);
  const photo = photos[index];
  const total = photos.length;

  const [level, setLevel] = useState<Level>(2);
  const [info, setInfo] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [quiet, setQuiet] = useState(false);
  const [closing, setClosing] = useState<false | "morph" | "fade">(false);
  const [zoom, setZoom] = useState<{ mode: ZoomMode; percent: number }>({
    mode: "fit",
    percent: 100
  });
  const [status, setStatus] = useState<SlideStatus>("loading");
  const [retry, setRetry] = useState(0);
  /** What is on screen: it follows `photo` once the next picture is decoded. */
  const [shown, setShown] = useState<{
    photo: Photo;
    previous: Photo | null;
    from: -1 | 0 | 1;
    serial: number;
  }>(() => ({ photo, previous: null, from: 0, serial: 0 }));

  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const panRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const detailControlsRef = useRef<HTMLDivElement | null>(null);
  const closeGlassRef = useRef<HTMLButtonElement | null>(null);
  const panelGlassRef = useRef<HTMLDivElement | null>(null);
  const toolsRef = useRef<HTMLDivElement | null>(null);
  const setFrame = useCallback((element: HTMLDivElement | null) => {
    frameRef.current = element;
  }, []);
  const setPan = useCallback((element: HTMLDivElement | null) => {
    panRef.current = element;
  }, []);

  const viewRef = useRef<View>({ mode: "fit", scale: 1, x: 0, y: 0 });
  const canvasRef = useRef<Size>({ w: 1, h: 1 });
  const imageRef = useRef<Size>({ w: 1, h: 1 });
  const boxRef = useRef<Box | null>(null);
  const radiusRef = useRef(PREVIEW_RADIUS);
  const placedRef = useRef<{ id: string; level: Level; info: boolean; chrome: boolean } | null>(
    null
  );
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef({
    start: { x: 0, y: 0 },
    travel: 0,
    multi: false,
    onPhoto: false,
    pinch: 1,
    mid: { x: 0, y: 0 }
  });
  const step = useRef<-1 | 0 | 1>(0);
  const idleTimer = useRef(0);
  const closeTimer = useRef(0);
  const closingRef = useRef(false);
  /** True while the browser is in a fullscreen this viewer asked for. */
  const ownsFullscreen = useRef(false);

  /* ---- Files ---- */

  const edge = useState(screenEdge)[0];
  const cache = useRef(new Map<string, PhotoSources>());
  const sourcesFor = useCallback(
    (p: Photo) => {
      let sources = cache.current.get(p.id);
      if (!sources) {
        sources = photoSources(p, edge);
        cache.current.set(p.id, sources);
      }
      return sources;
    },
    [edge]
  );
  /** The photo opened first starts from the thumbnail the page has already loaded. */
  const firstPreview = useState(() => {
    const origin = getOrigin?.(photo.id);
    const src = origin instanceof HTMLImageElement ? origin.currentSrc : "";
    return src ? { id: photo.id, src } : null;
  })[0];
  const previewFor = useCallback(
    (p: Photo) => (firstPreview?.id === p.id ? firstPreview.src : sourcesFor(p).preview.url),
    [firstPreview, sourcesFor]
  );
  /** The real size of each largest file, once it has loaded. */
  const realSize = useRef(new Map<string, Size>());
  const imageSize = useCallback(
    (p: Photo) => realSize.current.get(p.id) ?? sourcesFor(p).detail[0].size,
    [sourcesFor]
  );

  /* ---- Latest values for handlers that outlive a render ---- */

  const live = useRef({ level, info, chrome, photos, index, shown: shown.photo, onNavigate });
  const closeRef = useRef(onClose);
  const originRef = useRef(getOrigin);
  useLayoutEffect(() => {
    live.current = { level, info, chrome, photos, index, shown: shown.photo, onNavigate };
    closeRef.current = onClose;
    originRef.current = getOrigin;
  });

  /* ---- Detail view: transform, zoom, idle controls ---- */

  /** Writes the detail view's zoom and offset to the pan layer; `ease` glides there (presets only). */
  const applyView = useCallback((ease = false) => {
    const pan = panRef.current;
    if (!pan) return;
    if (live.current.level !== 3) {
      pan.style.transition = "";
      pan.style.transform = "";
      setZoom((z) => (z.mode === "fit" ? z : { ...z, mode: "fit" }));
      return;
    }
    const view = viewRef.current;
    const fit = fitScale(canvasRef.current, imageRef.current);
    pan.style.transition = ease && motionAllowed() ? `transform ${PRESET_MS}ms ease-out` : "none";
    pan.style.transform = `translate3d(${view.x.toFixed(2)}px, ${view.y.toFixed(2)}px, 0) scale(${(view.scale / fit).toFixed(5)})`;
    const percent = Math.round(view.scale * 100);
    setZoom((z) =>
      z.mode === view.mode && z.percent === percent ? z : { mode: view.mode, percent }
    );
  }, []);

  /** A gesture that starts during a glide continues from where the picture is, not where it was going. */
  const settleView = useCallback(() => {
    const pan = panRef.current;
    if (!pan || live.current.level !== 3) return;
    if (!pan.getAnimations().some((a) => a instanceof CSSTransition)) return;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(pan).transform);
    const fit = fitScale(canvasRef.current, imageRef.current);
    viewRef.current = { ...viewRef.current, scale: matrix.a * fit, x: matrix.e, y: matrix.f };
    pan.style.transition = "none";
    pan.style.transform = `translate3d(${matrix.e}px, ${matrix.f}px, 0) scale(${matrix.a})`;
  }, []);

  const wake = useCallback(() => {
    if (live.current.level !== 3) return;
    setQuiet(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      const controls = detailControlsRef.current;
      // Paused while the controls are in use; leaving them starts the count again.
      if (controls?.querySelector(":hover, :focus-visible") || pointers.current.size) return;
      setQuiet(true);
    }, IDLE_MS);
  }, []);

  /* ---- Layout ---- */

  /**
   * Puts the photo's frame where the current level and panel want it. With `timing`, it moves there
   * from wherever the picture is on screen now, so a change made mid-animation continues from it.
   */
  const place = useCallback(
    (timing?: Timing) => {
      const root = rootRef.current;
      const frame = frameRef.current;
      const pan = panRef.current;
      if (!root || !frame || !pan) return;
      const canvas = { w: root.clientWidth, h: root.clientHeight };
      if (!canvas.w || !canvas.h) return;
      canvasRef.current = canvas;
      const image = imageRef.current;
      const state = live.current;

      let before: (Box & { radius: number }) | null = null;
      if (timing && boxRef.current && motionAllowed()) {
        const rect = pan.getBoundingClientRect();
        const scale = rect.width / (frame.offsetWidth || rect.width || 1);
        before = {
          ...boxOf(rect),
          radius: (parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0) * scale
        };
      }

      const mode = panelMode(canvas);
      if (root.dataset.panel !== mode) root.dataset.panel = mode;

      let box: Box;
      let radius = 0;
      if (state.level === 3) {
        const fit = fitScale(canvas, image);
        const width = image.w * fit;
        const height = image.h * fit;
        box = { left: (canvas.w - width) / 2, top: (canvas.h - height) / 2, width, height };
        viewRef.current = resolveView(viewRef.current, canvas, image);
      } else {
        const panel = panelRef.current;
        const input = {
          viewport: canvas,
          image,
          mode,
          panel: panel
            ? { width: panel.offsetWidth, height: panel.offsetHeight, top: panel.offsetTop }
            : { width: 0, height: 0, top: canvas.h },
          safeTop: parseFloat(getComputedStyle(root).paddingTop) || 0
        };
        // The side panel waits where it will open, next to the photo as it will then be.
        const open = previewLayout({ ...input, immersive: false, info: true });
        if (panel && open.panelLeft !== null)
          panel.style.setProperty("--pv-panel-x", `${open.panelLeft.toFixed(1)}px`);
        box = previewLayout({ ...input, immersive: !state.chrome, info: state.info }).photo;
        radius = state.chrome ? PREVIEW_RADIUS : 0;
      }

      frame.style.left = `${box.left.toFixed(2)}px`;
      frame.style.top = `${box.top.toFixed(2)}px`;
      frame.style.width = `${box.width.toFixed(2)}px`;
      frame.style.height = `${box.height.toFixed(2)}px`;
      frame.style.borderRadius = `${radius}px`;
      boxRef.current = box;
      radiusRef.current = radius;
      applyView();
      if (before && timing) animateFrame(frame, box, before, { ...box, radius }, timing);
      else if (!timing) for (const animation of frame.getAnimations()) animation.cancel();
    },
    [applyView]
  );

  /* ---- Which photo is on screen ---- */

  useEffect(() => {
    if (photo.id === shown.photo.id) return;
    const controller = new AbortController();
    let done = false;
    const commit = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      setStatus("loading");
      setShown((current) => ({
        photo,
        previous: current.photo,
        from: step.current || 1,
        serial: current.serial + 1
      }));
    };
    // Swap once the next picture can be painted; a slow one is not waited for.
    const timer = window.setTimeout(commit, SWAP_WAIT_MS);
    decodeImage(previewFor(photo), controller.signal).then(commit, commit);
    return () => {
      done = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [photo, shown.photo.id, previewFor]);

  // The photo that left is removed once it has faded.
  useEffect(() => {
    if (!shown.previous) return;
    const serial = shown.serial;
    const timer = window.setTimeout(
      () =>
        setShown((current) =>
          current.serial === serial ? { ...current, previous: null } : current
        ),
      LEAVE_MS
    );
    return () => window.clearTimeout(timer);
  }, [shown.previous, shown.serial]);

  // Neighbours' previews, through the site's own prefetch queue (it follows the quality tier).
  useEffect(() => {
    for (const direction of [1, -1] as const) {
      const next = neighbourIndex(index, direction, photos.length);
      if (next >= 0) void prefetchImage(sourcesFor(photos[next]).preview.url);
    }
  }, [index, photos, sourcesFor]);

  // The thumbnail of the photo on screen is the one the picture flies back to; it hides meanwhile.
  useEffect(() => {
    const origin = originRef.current?.(shown.photo.id);
    origin?.setAttribute("data-viewer-origin", "");
    return () => origin?.removeAttribute("data-viewer-origin");
  }, [shown.photo.id]);

  // Every change of photo, level or panel is laid out here, before paint.
  useLayoutEffect(() => {
    const before = placedRef.current;
    const now = { id: shown.photo.id, level, info, chrome };
    placedRef.current = now;
    if (!before || before.id !== now.id) {
      imageRef.current = imageSize(shown.photo);
      if (level === 3)
        viewRef.current = nextPhotoView(viewRef.current, canvasRef.current, imageRef.current);
      place();
      return;
    }
    if (before.level !== now.level) {
      viewRef.current = presetView("fit", canvasRef.current, imageRef.current);
      for (const animation of panRef.current?.getAnimations() ?? []) animation.cancel();
      place(LEVEL);
      return;
    }
    if (before.info !== now.info || before.chrome !== now.chrome) place(PANEL);
  }, [shown.photo, level, info, chrome, place, imageSize]);

  // The window, the fullscreen state and the panel's own height all move the photo.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const relayout = () => place();
    // An observer reports once as soon as it starts, with nothing changed; laying out then would
    // cut the opening animation short.
    const measure = () =>
      `${root.clientWidth}x${root.clientHeight}:${panelRef.current?.offsetWidth ?? 0}x${panelRef.current?.offsetHeight ?? 0}`;
    let seen = measure();
    const observer = new ResizeObserver(() => {
      const now = measure();
      if (now === seen) return;
      seen = now;
      relayout();
    });
    observer.observe(root);
    if (panelRef.current) observer.observe(panelRef.current);
    window.addEventListener("orientationchange", relayout);
    return () => {
      observer.disconnect();
      window.removeEventListener("orientationchange", relayout);
    };
  }, [place]);

  const onDetailSize = useCallback(
    (id: string, size: Size) => {
      realSize.current.set(id, size);
      if (id !== live.current.shown.id) return;
      const from = imageRef.current;
      if (from.w === size.w && from.h === size.h) return;
      imageRef.current = size;
      if (live.current.level === 3)
        viewRef.current = retargetView(viewRef.current, canvasRef.current, from, size);
      place();
    },
    [place]
  );

  /* ---- Actions ---- */

  const go = useCallback((direction: -1 | 1) => {
    const { photos: list, index: at, onNavigate: navigate } = live.current;
    const next = neighbourIndex(at, direction, list.length);
    if (next < 0) return;
    step.current = direction;
    // A second press before the next render goes on from here, not from the photo still on screen.
    live.current.index = next;
    navigate(list[next].id);
  }, []);

  const exitFullscreen = useCallback(() => {
    if (!ownsFullscreen.current) return;
    ownsFullscreen.current = false;
    if (document.fullscreenElement === rootRef.current)
      void document.exitFullscreen?.().catch(() => {});
  }, []);

  const enterDetail = useCallback((fullscreen: boolean) => {
    if (closingRef.current) return;
    setLevel(3);
    setQuiet(false);
    if (!fullscreen) return;
    const root = rootRef.current;
    // Asked for inside the click or key press. Where the browser has no fullscreen for elements, or
    // refuses, the detail view stays inside the page.
    if (!root || typeof root.requestFullscreen !== "function" || document.fullscreenElement) return;
    ownsFullscreen.current = true;
    root.requestFullscreen().catch(() => {
      ownsFullscreen.current = false;
    });
  }, []);

  /** Back to the preview. Safe to call twice: the Esc key and the browser's own exit both end here. */
  const leaveDetail = useCallback(() => {
    window.clearTimeout(idleTimer.current);
    pointers.current.clear();
    setLevel(2);
    setQuiet(false);
    exitFullscreen();
  }, [exitFullscreen]);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const finish = () => closeRef.current();
    if (!motionAllowed()) {
      finish();
      return;
    }
    const frame = frameRef.current;
    const box = boxRef.current;
    const origin = originBox(originRef.current?.(live.current.shown.id));
    if (frame && box) {
      const rect = (panRef.current ?? frame).getBoundingClientRect();
      const from = { ...boxOf(rect), radius: radiusRef.current };
      // Back to its thumbnail; if that is off screen or gone, it fades where it is.
      if (origin) animateFrame(frame, box, from, origin, CLOSE, true);
      else frame.animate([{ opacity: 1 }, { opacity: 0 }], { ...CLOSE, fill: "forwards" });
    }
    const bar = barRef.current;
    const dock = document.querySelector<HTMLElement>(".siteTabGlass")?.getBoundingClientRect();
    const morph = Boolean(bar && dock?.width);
    if (bar && dock && morph) {
      const own = bar.getBoundingClientRect();
      bar.animate(
        [
          { width: `${own.width}px`, translate: "-50% 0" },
          {
            width: `${dock.width}px`,
            translate: `calc(-50% + ${(dock.left + dock.width / 2 - (own.left + own.width / 2)).toFixed(1)}px) ${(dock.bottom - own.bottom).toFixed(1)}px`
          }
        ],
        { duration: CLOSE.duration, easing: EASE, fill: "forwards" }
      );
    }
    setClosing(morph ? "morph" : "fade");
    closeTimer.current = window.setTimeout(finish, CLOSE.duration);
  }, []);

  const preset = useCallback(
    (mode: "fit" | "fill" | "actual") => {
      settleView();
      viewRef.current = presetView(mode, canvasRef.current, imageRef.current);
      applyView(true);
      wake();
    },
    [applyView, settleView, wake]
  );

  const zoomBy = useCallback(
    (factor: number, anchor: Point = { x: 0, y: 0 }, ease = true) => {
      settleView();
      viewRef.current = zoomAt(
        viewRef.current,
        factor,
        anchor,
        canvasRef.current,
        imageRef.current
      );
      applyView(ease);
      wake();
    },
    [applyView, settleView, wake]
  );

  const toggleInfo = useCallback(() => {
    // With the controls hidden, the key first brings them back, panel included.
    if (!live.current.chrome) {
      setChrome(true);
      setInfo(true);
    } else setInfo((open) => !open);
  }, []);

  /* ---- Mount: lock the page, take focus, open from the thumbnail ---- */

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const unlock = lockViewport();
    document.body.setAttribute("data-photo-viewer", "");
    return () => {
      window.clearTimeout(idleTimer.current);
      window.clearTimeout(closeTimer.current);
      document.body.removeAttribute("data-photo-viewer");
      unlock();
      if (ownsFullscreen.current && document.fullscreenElement)
        void document.exitFullscreen?.().catch(() => {});
      ownsFullscreen.current = false;
      // Focus goes back to the photo that was last on screen, or to whatever opened the viewer.
      const card = originRef.current?.(live.current.shown.id)?.closest<HTMLElement>("button, a");
      const target = card ?? previous;
      if (target?.isConnected) target.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const frame = frameRef.current;
    const box = boxRef.current;
    root?.focus({ preventScroll: true });
    if (!root || !frame || !box || !motionAllowed()) return;
    const running: Animation[] = [];
    const origin = originBox(originRef.current?.(live.current.shown.id));
    running.push(
      origin
        ? animateFrame(frame, box, origin, { ...box, radius: radiusRef.current }, OPEN)
        : frame.animate([{ opacity: 0 }, { opacity: 1 }], OPEN)
    );
    // The bar grows out of the site's tab bar, which is hidden from now on: one bar at a time.
    const bar = barRef.current;
    const dock = document.querySelector<HTMLElement>(".siteTabGlass")?.getBoundingClientRect();
    if (bar && dock?.width) {
      const own = bar.getBoundingClientRect();
      running.push(
        bar.animate(
          [
            {
              width: `${dock.width}px`,
              translate: `calc(-50% + ${(dock.left + dock.width / 2 - (own.left + own.width / 2)).toFixed(1)}px) ${(dock.bottom - own.bottom).toFixed(1)}px`
            },
            { width: `${own.width}px`, translate: "-50% 0" }
          ],
          { duration: BAR_MS, easing: EASE }
        )
      );
    }
    return () => running.forEach((animation) => animation.cancel());
  }, []);

  /* ---- Fullscreen ---- */

  useEffect(() => {
    const onChange = () => {
      // Left by the browser (its own Esc, a system gesture): one step back, to the preview.
      if (!document.fullscreenElement && ownsFullscreen.current) {
        ownsFullscreen.current = false;
        leaveDetail();
      }
      place();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [leaveDetail, place]);

  useEffect(() => {
    if (level === 3) wake();
    else window.clearTimeout(idleTimer.current);
  }, [level, wake]);

  /* ---- Keyboard ---- */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root || closingRef.current) return;
      // The browser's and the system's own shortcuts stay theirs.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      const state = live.current;
      wake();

      if (event.key === "Tab") {
        // Focus stays inside the viewer, on the controls that are shown.
        const items = [...root.querySelectorAll<HTMLElement>("button, a[href]")].filter(
          (item) => !item.closest("[inert]") && !item.hasAttribute("disabled")
        );
        if (!items.length) {
          event.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        const inside = active instanceof HTMLElement && items.includes(active);
        if (event.shiftKey && (active === first || !inside)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !inside)) {
          event.preventDefault();
          first.focus();
        }
        return;
      }

      // A focused button answers Space and Enter itself; handling them here too would act twice.
      if ((event.key === " " || event.key === "Enter") && target?.closest("button, a[href]"))
        return;

      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      let action: (() => void) | undefined;
      if (state.level === 3) {
        action = {
          Escape: leaveDetail,
          f: leaveDetail,
          ArrowLeft: () => go(-1),
          ArrowRight: () => go(1),
          " ": () => preset(viewRef.current.mode === "fit" ? "fill" : "fit"),
          "0": () => preset("fit"),
          "1": () => preset("actual"),
          "+": () => zoomBy(ZOOM_STEP),
          "=": () => zoomBy(ZOOM_STEP),
          "-": () => zoomBy(1 / ZOOM_STEP)
        }[key];
      } else {
        action = {
          Escape: () => {
            const next = escapeStep(state);
            if (next === "showChrome") setChrome(true);
            else if (next === "closeInfo") setInfo(false);
            else requestClose();
          },
          ArrowLeft: () => go(-1),
          ArrowRight: () => go(1),
          i: toggleInfo,
          f: () => enterDetail(true),
          " ": () => setChrome((visible) => !visible)
        }[key];
      }
      if (!action) return;
      event.preventDefault();
      // The bar is a composite widget with arrow-key handling of its own; these keys are the viewer's.
      event.stopPropagation();
      action();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enterDetail, go, leaveDetail, preset, requestClose, toggleInfo, wake, zoomBy]);

  /* ---- Pointer: click, swipe, drag, pinch ---- */

  const fromCentre = (client: Point): Point => ({
    x: client.x - canvasRef.current.w / 2,
    y: client.y - canvasRef.current.h / 2
  });
  const pinchState = () => {
    const [a, b] = [...pointers.current.values()];
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || closingRef.current) return;
    const point = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, point);
    const g = gesture.current;
    if (pointers.current.size === 1) {
      g.start = point;
      g.travel = 0;
      g.multi = false;
      g.onPhoto = Boolean(frameRef.current?.contains(event.target as Node));
    } else {
      // From here on no finger that lifts can count as a click or a swipe.
      g.multi = true;
      const pinch = pinchState();
      g.pinch = pinch.distance;
      g.mid = pinch.mid;
    }
    if (live.current.level === 3) {
      settleView();
      wake();
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const detail = live.current.level === 3;
    if (detail) wake();
    const last = pointers.current.get(event.pointerId);
    if (!last) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    const g = gesture.current;
    g.travel = Math.max(g.travel, Math.hypot(point.x - g.start.x, point.y - g.start.y));
    if (!detail) return;
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (pointers.current.size >= 2) {
      const pinch = pinchState();
      let view = zoomAt(
        viewRef.current,
        pinch.distance / g.pinch,
        fromCentre(pinch.mid),
        canvas,
        image
      );
      view = panBy(view, { x: pinch.mid.x - g.mid.x, y: pinch.mid.y - g.mid.y }, canvas, image);
      viewRef.current = view;
      g.pinch = pinch.distance;
      g.mid = pinch.mid;
      applyView();
      return;
    }
    // At "fit" there is nothing to pan: a horizontal drag is a swipe to the next photo.
    if (isClick(g.travel, false) || viewRef.current.mode === "fit") return;
    viewRef.current = panBy(
      viewRef.current,
      { x: point.x - last.x, y: point.y - last.y },
      canvas,
      image
    );
    stageRef.current?.setAttribute("data-dragging", "");
    applyView();
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(event.pointerId)) return;
    if (pointers.current.size) return;
    stageRef.current?.removeAttribute("data-dragging");
    const g = gesture.current;
    const state = live.current;
    const delta = { x: event.clientX - g.start.x, y: event.clientY - g.start.y };
    const direction = swipeDirection(delta, g.multi);
    if (direction && (state.level === 2 || viewRef.current.mode === "fit")) {
      go(direction);
      return;
    }
    if (!isClick(g.travel, g.multi)) {
      wake();
      return;
    }
    if (state.level === 3) {
      if (g.onPhoto) {
        viewRef.current = tapView(viewRef.current, canvasRef.current, imageRef.current);
        applyView(true);
      }
      wake();
    } else if (!state.chrome) setChrome(true);
    else if (g.onPhoto) enterDetail(false);
  };

  /** The system took the pointer (a scroll, an alert, another window): no click, no swipe. */
  const dropPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    gesture.current.multi = true;
    if (!pointers.current.size) stageRef.current?.removeAttribute("data-dragging");
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // Not passive: the wheel zooms the picture instead of scrolling anything.
    const onWheel = (event: WheelEvent) => {
      if (live.current.level !== 3) return;
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      zoomBy(Math.exp(-delta * 0.0016), fromCentre({ x: event.clientX, y: event.clientY }), false);
    };
    const onBlur = () => {
      pointers.current.clear();
      gesture.current.multi = true;
      stage.removeAttribute("data-dragging");
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("blur", onBlur);
    return () => {
      stage.removeEventListener("wheel", onWheel);
      window.removeEventListener("blur", onBlur);
    };
  }, [zoomBy]);

  // Like the bars: each piece of glass keeps its marks readable over whatever is behind it.
  useBackdropTone(closeGlassRef, { variant: navigation.glass, enabled: level === 2 && chrome });
  useBackdropTone(panelGlassRef, { variant: "regular", enabled: level === 2 && chrome && info });
  useBackdropTone(toolsRef, { variant: navigation.glass, enabled: level === 3 });

  /* ---- Render ---- */

  const title = getPhotoField(shown.photo.title, lang);
  const sources = sourcesFor(shown.photo);
  const single = total < 2;
  const counter = { index: pad(index + 1), total: pad(total) };

  const barItems: GlassBarItem[] = [
    {
      value: "prev",
      label: t("photo.prev"),
      title: `${t("photo.prev")} (←)`,
      content: <ChevronLeft aria-hidden="true" />,
      onSelect: () => go(-1),
      disabled: single
    },
    {
      value: "back",
      label: `${t("photo.back")} · ${t("photo.counter", counter)}`,
      title: t("photo.back"),
      className: "pvCounter",
      content: (
        <>
          <span>{counter.index}</span>
          <i aria-hidden="true">/</i>
          <span>{counter.total}</span>
        </>
      ),
      onSelect: requestClose
    },
    {
      value: "next",
      label: t("photo.next"),
      title: `${t("photo.next")} (→)`,
      content: <ChevronRight aria-hidden="true" />,
      onSelect: () => go(1),
      disabled: single
    },
    { separator: "tools" },
    {
      value: "info",
      label: t("photo.info"),
      title: `${t("photo.info")} (I)`,
      content: <Info aria-hidden="true" />,
      onSelect: toggleInfo,
      pressed: info
    },
    {
      value: "fullscreen",
      label: t("photo.fullscreen"),
      title: `${t("photo.fullscreen")} (F)`,
      content: <Maximize aria-hidden="true" />,
      onSelect: () => enterDetail(true)
    },
    {
      value: "immersive",
      label: t("photo.immersive"),
      title: `${t("photo.immersive")} (Space)`,
      content: <Eye aria-hidden="true" />,
      onSelect: () => setChrome(false)
    }
  ];

  const scaleItems: GlassBarItem[] = [
    {
      value: "fit",
      label: t("photo.zoom.fit"),
      title: `${t("photo.zoom.fit")} (0)`,
      content: t("photo.zoom.fit"),
      onSelect: () => preset("fit")
    },
    {
      value: "fill",
      label: t("photo.zoom.fill"),
      content: t("photo.zoom.fill"),
      onSelect: () => preset("fill")
    },
    { separator: "zoom" },
    {
      value: "out",
      label: t("photo.zoom.out"),
      title: `${t("photo.zoom.out")} (−)`,
      content: <Minus aria-hidden="true" />,
      onSelect: () => zoomBy(1 / ZOOM_STEP)
    },
    {
      value: "actual",
      label: `${zoom.percent}% · ${t("photo.zoom.actual")}`,
      title: `${t("photo.zoom.actual")} (1)`,
      className: "pvLevel",
      content: `${zoom.percent}%`,
      onSelect: () => preset("actual")
    },
    {
      value: "in",
      label: t("photo.zoom.in"),
      title: `${t("photo.zoom.in")} (+)`,
      content: <Plus aria-hidden="true" />,
      onSelect: () => zoomBy(ZOOM_STEP)
    }
  ];

  const detailFile = sources.detail[0];
  const hidden = level !== 2 || !chrome || Boolean(closing);

  return createPortal(
    <div
      ref={rootRef}
      className="photoViewer glassDark"
      data-backdrop="#070b11"
      role="dialog"
      aria-modal="true"
      aria-label={t("photo.viewer", { title })}
      tabIndex={-1}
      data-level={level}
      data-info={info ? "on" : "off"}
      data-chrome={chrome ? "on" : "off"}
      data-zoom={zoom.mode}
      data-quiet={level === 3 && quiet ? "" : undefined}
      data-closing={closing || undefined}
    >
      <div className="pvBackdrop" aria-hidden="true">
        <Ambient url={previewFor(shown.photo)} tones={shown.photo.tones} />
        <div className="pvVeil" />
        <div className="pvCanvas" />
      </div>

      <div
        ref={stageRef}
        className="pvStage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={dropPointer}
        onLostPointerCapture={dropPointer}
      >
        {shown.previous && level === 2 ? (
          <PhotoSlide
            key={shown.previous.id}
            alt=""
            tones={shown.previous.tones}
            sources={sourcesFor(shown.previous)}
            preview={previewFor(shown.previous)}
            detail={false}
            leaving
            enterFrom={0}
            retry={0}
          />
        ) : null}
        <PhotoSlide
          key={shown.photo.id}
          alt={getPhotoField(shown.photo.alt, lang) || title}
          tones={shown.photo.tones}
          sources={sources}
          preview={previewFor(shown.photo)}
          detail={level === 3}
          leaving={false}
          enterFrom={level === 2 ? shown.from : 0}
          retry={retry}
          frameRef={setFrame}
          panRef={setPan}
          onDetailSize={(size) => onDetailSize(shown.photo.id, size)}
          onStatus={setStatus}
        />
      </div>

      <div className="pvControls" inert={hidden}>
        <div className="pvCloseDock">
          <button
            ref={closeGlassRef}
            type="button"
            className="cupertino cupertino-glass pvRound"
            aria-label={t("photo.back")}
            title={`${t("photo.back")} (Esc)`}
            onClick={requestClose}
          >
            <GlassSurface variant={navigation.glass} strength={navigation.refraction} />
            <X aria-hidden="true" />
          </button>
        </div>

        <div ref={panelRef} className="pvPanel" inert={!info}>
          <div ref={panelGlassRef} className="cupertino cupertino-glass pvPanelGlass">
            <GlassSurface
              variant="regular"
              strength={navigation.refraction}
              chroma={false}
              interactive={false}
            />
            <ScrollArea className="pvPanelScroll" viewportClassName="pvPanelBody">
              <PhotoInfo photo={shown.photo} titleId={titleId} />
            </ScrollArea>
          </div>
        </div>

        <div ref={barRef} className="pvBar">
          <GlassBar
            items={barItems}
            selected={info ? "info" : null}
            follow
            label={t("photo.viewer.browse")}
            navigation={navigation}
          />
        </div>
      </div>

      <div
        ref={detailControlsRef}
        className="pvControls pvDetailControls"
        inert={level !== 3 || quiet}
        onPointerLeave={wake}
        onBlur={wake}
      >
        <LiquidGlass
          ref={toolsRef}
          className="pvTools"
          variant={navigation.glass}
          strength={navigation.refraction}
          interactive={false}
        >
          <a
            className="pvTool"
            href={detailFile.url}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
          >
            <span>{t(sources.detailIsOriginal ? "photo.openOriginal" : "photo.openPreview")}</span>
            <ExternalLink aria-hidden="true" />
          </a>
          <button
            type="button"
            className="pvTool"
            aria-label={t("photo.exitDetail")}
            title={`${t("photo.exitDetail")} (Esc)`}
            onClick={leaveDetail}
          >
            <X aria-hidden="true" />
          </button>
        </LiquidGlass>

        <div className="pvScale">
          <GlassBar
            items={scaleItems}
            selected={zoom.mode === "fit" || zoom.mode === "fill" ? zoom.mode : null}
            label={t("photo.viewer.zoom")}
            navigation={navigation}
            className="isCompact"
          />
        </div>
      </div>

      {status === "failed" ? (
        <div className="pvNotice" role="alert">
          <span>{t("photo.loadFailed")}</span>
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            {t("photo.retry")}
          </button>
        </div>
      ) : null}

      <p className="pvLive" aria-live="polite">
        {title} · {t("photo.counter", counter)}
      </p>
    </div>,
    document.body
  );
}

/**
 * Light from the photo itself: its small preview, blurred wide, behind everything. Two layers trade
 * places by opacity alone, so the blur is never animated; a run of quick changes settles on the last.
 */
function Ambient({ url, tones }: { url: string; tones?: string }) {
  type Layer = { url: string; tones?: string };
  const [layers, setLayers] = useState<{ pair: [Layer, Layer]; active: 0 | 1 }>({
    pair: [{ url, tones }, { url: "" }],
    active: 0
  });
  const current = layers.pair[layers.active].url;
  useEffect(() => {
    if (url === current) return;
    const controller = new AbortController();
    const show = () =>
      setLayers((now) => {
        const next = now.active === 0 ? 1 : 0;
        const pair: [Layer, Layer] = [...now.pair];
        pair[next] = { url, tones };
        return { pair, active: next };
      });
    // A little after the photo, and only once the picture can be painted.
    const timer = window.setTimeout(
      () => decodeImage(url, controller.signal).then(show, () => {}),
      140
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [url, tones, current]);
  return (
    <div className="pvAmbient">
      {layers.pair.map((layer, i) => (
        <div
          key={i}
          className={i === layers.active ? "isOn" : undefined}
          // Blurred this far the picture is close to one colour, which the glass over it can use.
          data-backdrop={meanTone(layer.tones)}
          style={
            layer.url ? { backgroundImage: `url("${layer.url.replace(/"/g, "%22")}")` } : undefined
          }
        />
      ))}
    </div>
  );
}
