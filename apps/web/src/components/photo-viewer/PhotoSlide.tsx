import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { cx } from "../../lib/cx";
import type { Size } from "./geometry";
import { decodeImage, type PhotoFile, type PhotoSources } from "./sources";

export type SlideStatus = "loading" | "ready" | "failed";

/**
 * One photo in the viewer: a frame the viewer lays out (`frame`), a layer the detail view zooms and
 * pans (`pan`), and the picture. The quick preview shows first; the file that suits the screen, and
 * in the detail view the largest one, replace it once they are decoded. A file that fails leaves the
 * one on screen in place.
 */
export default function PhotoSlide({
  alt,
  tones,
  sources,
  preview,
  detail,
  leaving,
  enterFrom,
  retry,
  frameRef,
  panRef,
  onDetailSize,
  onStatus
}: {
  alt: string;
  /** The photo's measured tones (Photo.tones), for the glass over the picture. */
  tones?: string;
  sources: PhotoSources;
  /** The quick first picture: the page's own thumbnail when it is there, else the preview file. */
  preview: string;
  /** Whether the detail view wants the largest file. */
  detail: boolean;
  /** The photo that was on screen until now, fading out under the new one. */
  leaving: boolean;
  /** -1 enters from the left, 1 from the right, 0 without motion (the first photo, detail view). */
  enterFrom: -1 | 0 | 1;
  /** Changes when the visitor asks to try a failed picture again. */
  retry: number;
  frameRef?: (element: HTMLDivElement | null) => void;
  panRef?: (element: HTMLDivElement | null) => void;
  onDetailSize?: (size: Size) => void;
  onStatus?: (status: SlideStatus) => void;
}) {
  const pan = useRef<HTMLDivElement | null>(null);
  const [best, setBest] = useState<PhotoFile | null>(null);
  const [previewState, setPreviewState] = useState<"loading" | "ready" | "failed">("loading");
  const [failed, setFailed] = useState(false);
  const bestRef = useRef<PhotoFile | null>(null);
  const report = useRef({ onDetailSize, onStatus });
  useLayoutEffect(() => {
    report.current = { onDetailSize, onStatus };
  });

  const lastRetry = useRef(retry);
  useEffect(() => {
    if (lastRetry.current === retry) return;
    lastRetry.current = retry;
    setPreviewState("loading");
  }, [retry]);

  const setPan = useCallback(
    (element: HTMLDivElement | null) => {
      pan.current = element;
      panRef?.(element);
    },
    [panRef]
  );

  // Enter: fade and settle in from the side the visitor moved towards.
  useLayoutEffect(() => {
    const element = pan.current;
    if (!element || !enterFrom || leaving) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = element.animate(
      [
        { opacity: 0.25, transform: `translateX(${enterFrom * 15}px) scale(0.985)` },
        { opacity: 1, transform: "none" }
      ],
      { duration: 320, easing: "ease-out" }
    );
    return () => animation.cancel();
    // Once, when the slide appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The better file: decoded off screen, then swapped in. Candidates run from the wanted size down.
  useEffect(() => {
    if (leaving) return;
    // The preview asks for the screen-sized file; if that one will not load, the next smaller does.
    const candidates = detail
      ? sources.detail
      : [
          sources.display,
          ...sources.detail.filter(
            (file) => file.url !== sources.display.url && file.size.w < sources.display.size.w
          )
        ];
    const current = bestRef.current;
    const wanted = candidates.filter(
      (file) => file.url !== preview && (!current || file.size.w > current.size.w)
    );
    if (current && candidates[0] && current.url === candidates[0].url) return;
    if (!wanted.length) return;
    const controller = new AbortController();
    setFailed(false);
    void (async () => {
      for (const file of wanted) {
        try {
          const size = await decodeImage(file.url, controller.signal);
          if (controller.signal.aborted) return;
          const loaded = { url: file.url, size: size.w && size.h ? size : file.size };
          bestRef.current = loaded;
          setBest(loaded);
          if (detail) report.current.onDetailSize?.(loaded.size);
          return;
        } catch {
          // The next smaller file.
        }
      }
      if (!controller.signal.aborted) setFailed(true);
    })();
    return () => controller.abort();
  }, [detail, sources, preview, leaving, retry]);

  // A file already on screen from the preview level still tells the detail view its size.
  useEffect(() => {
    if (detail && best && best.url === sources.detail[0]?.url)
      report.current.onDetailSize?.(best.size);
  }, [detail, best, sources]);

  const nothing = previewState === "failed" && !best;
  const status: SlideStatus =
    failed || nothing ? "failed" : best || previewState === "ready" ? "ready" : "loading";
  useEffect(() => {
    if (!leaving) report.current.onStatus?.(status);
  }, [status, leaving]);

  return (
    <div
      ref={frameRef}
      className={cx("pvFrame", leaving && "isLeaving")}
      data-status={status}
      aria-hidden={leaving || undefined}
    >
      <div ref={setPan} className="pvPan">
        {previewState !== "failed" ? (
          <img
            // A retry asks for the same address again.
            key={retry}
            className="pvImg"
            data-tones={tones}
            src={preview}
            alt={best ? "" : alt}
            draggable={false}
            decoding="async"
            onLoad={() => setPreviewState("ready")}
            onError={() => setPreviewState("failed")}
          />
        ) : null}
        {best ? (
          <img
            className="pvImg isBest"
            data-tones={tones}
            src={best.url}
            alt={alt}
            draggable={false}
          />
        ) : null}
      </div>
    </div>
  );
}
