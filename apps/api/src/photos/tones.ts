import { PHOTO_TONE_GRID } from "@liam-frost/content";
import sharp from "sharp";

import { fetchPublic } from "../lib/safe-fetch";
import type { LocalImageStore } from "../storage/local";
import { remoteThumbnail, variantFileName } from "./mapping";
import type { PhotoRepository } from "./types";
import type { ImageFields, PhotoVersionRepository } from "./versions";

type Raw = { data: Buffer; raw: { width: number; height: number; channels: 1 | 2 | 3 | 4 } };

/**
 * An image's colours on a PHOTO_TONE_GRID-square grid (see Photo.tones). The image is squeezed onto
 * the grid whatever its shape, so a cell is the same fraction of the picture along both edges.
 * `input` is an encoded image (bytes or a file) or pixels that are already decoded and upright.
 */
export async function measureTones(input: Buffer | string | Raw): Promise<string> {
  const image =
    typeof input === "string" || Buffer.isBuffer(input)
      ? sharp(input, { failOn: "none", animated: false }).rotate()
      : sharp(input.data, { raw: input.raw });
  const data = await image
    .resize(PHOTO_TONE_GRID, PHOTO_TONE_GRID, { fit: "fill" })
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  if (data.length !== PHOTO_TONE_GRID * PHOTO_TONE_GRID * 3)
    throw new Error("Unexpected pixel layout while measuring an image's tones");
  return data.toString("base64");
}

export type ToneBackfillDeps = {
  photos: PhotoRepository;
  versions: PhotoVersionRepository;
  store: LocalImageStore;
  maxBytes: number;
  fetchImpl?: typeof fetch;
  lookup?: (host: string) => Promise<string[]>;
  /** Pause between downloads from other sites, so a long list is not a burst. */
  remotePauseMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

/** The bytes to measure: the smallest size of a hosted image, or a small copy of a linked one. */
async function imageBytes(image: ImageFields, deps: ToneBackfillDeps): Promise<Buffer | null> {
  if (image.storage === "local") {
    const smallest = image.variants?.[0];
    if (!image.storageKey || !smallest) return null;
    return deps.store.readStored(image.storageKey, variantFileName(smallest.width));
  }
  if (!image.src) return null;
  const { data } = await fetchPublic(remoteThumbnail(image.src), {
    maxBytes: deps.maxBytes,
    fetchImpl: deps.fetchImpl,
    lookup: deps.lookup
  });
  return data;
}

/**
 * Measures the images that have no tones yet: those added before tones existed. Safe to run again.
 * Linked images are downloaded one at a time with a pause between them, and the first failed
 * download ends the run (the host may be refusing us): the rest wait for the next start.
 */
export async function backfillPhotoTones(deps: ToneBackfillDeps) {
  const pause = deps.remotePauseMs ?? 1500;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const result = { measured: 0, unreadable: 0, waiting: 0 };
  let remoteOpen = true;
  let downloads = 0;

  const measure = async (image: ImageFields): Promise<string | null> => {
    if (image.storage !== "local") {
      if (!remoteOpen) {
        result.waiting += 1;
        return null;
      }
      if (downloads++ > 0) await sleep(pause);
    }
    let bytes: Buffer | null;
    try {
      bytes = await imageBytes(image, deps);
    } catch {
      // Only a refused download closes the door on the other downloads; a file that cannot be
      // read from disk is that image's problem alone.
      if (image.storage === "local") bytes = null;
      else {
        remoteOpen = false;
        result.waiting += 1;
        return null;
      }
    }
    try {
      if (!bytes) throw new Error("No file");
      const tones = await measureTones(bytes);
      result.measured += 1;
      return tones;
    } catch {
      result.unreadable += 1;
      return null;
    }
  };

  for (const photo of await deps.photos.list({ includePrivate: true })) {
    let current = photo.tones ?? null;
    const versions = await deps.versions.list(photo.id);
    for (const version of versions) {
      if (version.tones) continue;
      const tones = await measure(version);
      if (!tones) continue;
      await deps.versions.setTones(version.id, tones);
      if (version.id === photo.currentVersionId) current = tones;
    }
    // A photo from before versions existed carries its only image itself.
    if (!current && !photo.currentVersionId) current = await measure(photo);
    // The photo shows its current version: it may have been measured while the photo was not.
    current ??= versions.find((version) => version.id === photo.currentVersionId)?.tones ?? null;
    if (!current || current === photo.tones) continue;
    // Measuring takes a while: the photo may show another image by now, whose tones came with it.
    const now = await deps.photos.get(photo.id);
    if (now && now.currentVersionId === photo.currentVersionId && now.src === photo.src)
      await deps.photos.update(photo.id, { tones: current });
  }
  return result;
}
