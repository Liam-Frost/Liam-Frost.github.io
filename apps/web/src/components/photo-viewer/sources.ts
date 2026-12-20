import type { Photo, PhotoVariant } from "@liam-frost/content";

import {
  buildFlickrStaticUrl,
  longestEdgeBySuffix,
  parseFlickrStaticUrl,
  type FlickrSizeSuffix
} from "../../images/flickr";
import type { Size } from "./geometry";

/** One file of a photo and the size it is expected to have. */
export type PhotoFile = { url: string; size: Size };

export type PhotoSources = {
  /** Small and quick: the first thing shown, and the ambient light behind the photo. */
  preview: PhotoFile;
  /** Enough for the preview at this screen's size. */
  display: PhotoFile;
  /** The largest public file, for the detail view. Smaller ones follow, to fall back on. */
  detail: PhotoFile[];
  /** Whether the largest public file has the photo's full size, i.e. may be called the original. */
  detailIsOriginal: boolean;
};

const FLICKR_ORDER: FlickrSizeSuffix[] = ["n", "z", "c", "b", "h", "k", "3k", "4k"];
const PREVIEW_EDGE = 640;

function longest(size: { width: number; height: number }) {
  return Math.max(size.width, size.height);
}

function scaled(original: Size, edge: number): Size {
  const long = Math.max(original.w, original.h, 1);
  const ratio = Math.min(1, edge / long);
  return {
    w: Math.max(1, Math.round(original.w * ratio)),
    h: Math.max(1, Math.round(original.h * ratio))
  };
}

function fromVariant(variant: PhotoVariant): PhotoFile {
  return { url: variant.url, size: { w: variant.width, h: variant.height } };
}

/** Longest edge, in device pixels, that fills this screen (device pixel ratio capped at 2). */
export function screenEdge() {
  if (typeof window === "undefined") return 1600;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return Math.ceil(Math.max(window.innerWidth, window.innerHeight) * dpr);
}

/**
 * The files of a photo the viewer uses. Uploaded photos list their generated sizes; Flickr photos
 * are addressed by size suffix; any other URL is used as it is.
 */
export function photoSources(photo: Photo, desiredEdge: number): PhotoSources {
  const original: Size = { w: Math.max(1, photo.width), h: Math.max(1, photo.height) };
  const originalEdge = Math.max(original.w, original.h);

  const variants = photo.variants?.length
    ? [...photo.variants].sort((a, b) => longest(a) - longest(b))
    : null;
  if (variants && !parseFlickrStaticUrl(photo.src)) {
    const small = variants.filter((v) => longest(v) <= PREVIEW_EDGE);
    const preview = small[small.length - 1] ?? variants[0];
    const display =
      variants.find((v) => longest(v) >= desiredEdge) ?? variants[variants.length - 1];
    const largest = variants[variants.length - 1];
    return {
      preview: fromVariant(preview),
      display: fromVariant(display),
      detail: [...variants].reverse().map(fromVariant),
      detailIsOriginal: longest(largest) >= originalEdge - 1
    };
  }

  if (parseFlickrStaticUrl(photo.src)) {
    const available = FLICKR_ORDER.filter((s) => longestEdgeBySuffix[s] <= originalEdge);
    const sizes = available.length ? available : (["n"] as FlickrSizeSuffix[]);
    const file = (suffix: FlickrSizeSuffix): PhotoFile => ({
      url: buildFlickrStaticUrl(photo.src, suffix),
      size: scaled(original, longestEdgeBySuffix[suffix])
    });
    const small = sizes.filter((s) => longestEdgeBySuffix[s] <= PREVIEW_EDGE);
    const preview = small[small.length - 1] ?? sizes[0];
    const display =
      sizes.find((s) => longestEdgeBySuffix[s] >= desiredEdge) ?? sizes[sizes.length - 1];
    const largest = sizes[sizes.length - 1];
    return {
      preview: file(preview),
      display: file(display),
      detail: [...sizes].reverse().map(file),
      detailIsOriginal: longestEdgeBySuffix[largest] >= originalEdge
    };
  }

  const only: PhotoFile = { url: photo.src, size: original };
  return { preview: only, display: only, detail: [only], detailIsOriginal: true };
}

/**
 * Load and decode an image. The returned promise never settles after `signal` aborts, so a photo
 * that is no longer wanted cannot overwrite the one on screen.
 */
export function decodeImage(url: string, signal: AbortSignal): Promise<Size> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return;
    const image = new Image();
    image.decoding = "async";
    const stop = () => {
      image.onload = null;
      image.onerror = null;
      // Lets the browser drop a download nobody is waiting for.
      image.src = "";
    };
    signal.addEventListener("abort", stop, { once: true });
    const done = () => {
      signal.removeEventListener("abort", stop);
      if (signal.aborted) return;
      resolve({ w: image.naturalWidth, h: image.naturalHeight });
    };
    image.onload = () => {
      if (typeof image.decode === "function") image.decode().then(done, done);
      else done();
    };
    image.onerror = () => {
      signal.removeEventListener("abort", stop);
      if (!signal.aborted) reject(new Error("Image failed to load"));
    };
    image.src = url;
  });
}
