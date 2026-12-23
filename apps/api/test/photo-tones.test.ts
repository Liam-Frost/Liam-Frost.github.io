import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PHOTO_TONE_GRID } from "@liam-frost/content";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { processImage } from "../src/photos/images";
import { toPublicPhoto, variantFileName } from "../src/photos/mapping";
import { backfillPhotoTones, measureTones } from "../src/photos/tones";
import { imageFields } from "../src/photos/versions";
import { LocalImageStore } from "../src/storage/local";
import { MemoryPhotoRepository, remotePhoto } from "./memory-photo-repository";
import { MemoryPhotoVersionRepository } from "./memory-photo-version-repository";

const CELLS = PHOTO_TONE_GRID * PHOTO_TONE_GRID;

/** The grid as [r, g, b] cells, row by row. */
function cells(tones: string) {
  const bytes = Buffer.from(tones, "base64");
  return Array.from({ length: bytes.length / 3 }, (_, i) => [...bytes.subarray(i * 3, i * 3 + 3)]);
}

let split: Buffer;
let plain: Buffer;

beforeAll(async () => {
  // Black on the left half, white on the right, in a wide picture.
  const white = await sharp({
    create: { width: 800, height: 400, channels: 3, background: "#fff" }
  })
    .png()
    .toBuffer();
  split = await sharp({ create: { width: 1600, height: 400, channels: 3, background: "#000" } })
    .composite([{ input: white, left: 800, top: 0 }])
    .png()
    .toBuffer();
  plain = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#246" } })
    .jpeg({ quality: 90 })
    .toBuffer();
});

describe("photo tones", () => {
  it("measures a fixed grid whatever the picture's shape", async () => {
    const grid = cells(await measureTones(split));
    expect(grid).toHaveLength(CELLS);
    for (let row = 0; row < PHOTO_TONE_GRID; row += 1) {
      const first = grid[row * PHOTO_TONE_GRID];
      const last = grid[row * PHOTO_TONE_GRID + PHOTO_TONE_GRID - 1];
      expect(Math.max(...first)).toBeLessThan(40);
      expect(Math.min(...last)).toBeGreaterThan(215);
    }
  });

  it("measures every processed image and shows the result on the public photo", async () => {
    const image = await processImage(plain);
    const grid = cells(image.tones);
    expect(grid).toHaveLength(CELLS);
    for (const [r, g, b] of grid) {
      expect(Math.abs(r - 0x22)).toBeLessThan(8);
      expect(Math.abs(g - 0x44)).toBeLessThan(8);
      expect(Math.abs(b - 0x66)).toBeLessThan(8);
    }
    const store = new LocalImageStore(mkdtempSync(join(tmpdir(), "lf-tones-")));
    expect(toPublicPhoto(remotePhoto({ tones: image.tones }), store).tones).toBe(image.tones);
    expect("tones" in toPublicPhoto(remotePhoto(), store)).toBe(false);
  });

  it("measures existing photos once, hosted from disk and linked ones by download", async () => {
    const store = new LocalImageStore(mkdtempSync(join(tmpdir(), "lf-tones-")));
    const photos = new MemoryPhotoRepository();
    const versions = new MemoryPhotoVersionRepository();
    const image = await processImage(plain);
    const key = "photos/hosted-1/aaaaaaaa";
    await store.writeAll(
      key,
      image.variants.map((v) => ({ name: variantFileName(v.width), data: v.data }))
    );
    const hosted = remotePhoto({
      id: "hosted-1",
      slug: "hosted-1",
      src: "",
      storage: "local",
      storageKey: key,
      variants: image.variants.map(({ width, height }) => ({ width, height }))
    });
    const linked = remotePhoto();
    const old = remotePhoto({ id: "old-1", slug: "old-1" });
    for (const row of [hosted, linked]) {
      const version = await versions.create({ photoId: row.id, ...imageFields(row) });
      await photos.create({ ...row, currentVersionId: version.id });
    }
    // From before versions existed: the photo itself is measured.
    await photos.create(old);

    const asked: string[] = [];
    const deps = {
      photos,
      versions,
      store,
      maxBytes: 1_000_000,
      lookup: async () => ["93.184.216.34"],
      fetchImpl: (async (url: string | URL | Request) => {
        asked.push(String(url));
        return new Response(new Uint8Array(plain), { headers: { "content-type": "image/jpeg" } });
      }) as typeof fetch,
      sleep: async () => undefined
    };
    expect(await backfillPhotoTones(deps)).toEqual({ measured: 3, unreadable: 0, waiting: 0 });
    // A small copy is enough, and the hosted photo needed no request.
    expect(asked).toEqual(Array(2).fill("https://live.staticflickr.com/1/2_abc_n.jpg"));
    for (const id of ["hosted-1", "remote-1", "old-1"])
      expect(cells((await photos.get(id))!.tones!)).toHaveLength(CELLS);
    for (const row of [hosted, linked])
      expect((await versions.list(row.id))[0].tones).toBe((await photos.get(row.id))!.tones);

    expect(await backfillPhotoTones(deps)).toEqual({ measured: 0, unreadable: 0, waiting: 0 });
    expect(asked).toHaveLength(2);
  });

  it("stops downloading at the first refusal and leaves the rest for the next start", async () => {
    const store = new LocalImageStore(mkdtempSync(join(tmpdir(), "lf-tones-")));
    const photos = new MemoryPhotoRepository();
    const versions = new MemoryPhotoVersionRepository();
    for (const id of ["a", "b", "c"]) await photos.create(remotePhoto({ id, slug: id }));
    let asked = 0;
    const result = await backfillPhotoTones({
      photos,
      versions,
      store,
      maxBytes: 1_000_000,
      lookup: async () => ["93.184.216.34"],
      fetchImpl: (async () => {
        asked += 1;
        return new Response("Rate limited", { status: 429 });
      }) as typeof fetch,
      sleep: async () => undefined
    });
    expect(asked).toBe(1);
    expect(result).toEqual({ measured: 0, unreadable: 0, waiting: 3 });
  });
});

describe("photo tones on the site", () => {
  it("reads a measured grid as pixels and as one colour, and refuses anything else", async () => {
    const { decodeTones, meanTone } = await import("../../web/src/lib/photoTones");
    const tones = await measureTones(split);
    const pixels = decodeTones(tones)!;
    expect([pixels.w, pixels.h, pixels.data.length]).toEqual([
      PHOTO_TONE_GRID,
      PHOTO_TONE_GRID,
      CELLS * 4
    ]);
    // Top-left cell is black, top-right is white, both opaque.
    expect([...pixels.data.subarray(0, 4)].slice(0, 3).every((v) => v < 40)).toBe(true);
    const last = (PHOTO_TONE_GRID - 1) * 4;
    expect([...pixels.data.subarray(last, last + 3)].every((v) => v > 215)).toBe(true);
    expect(pixels.data[3]).toBe(255);
    const mean = meanTone(tones)!.match(/\d+/g)!.map(Number);
    for (const channel of mean) expect(Math.abs(channel - 128)).toBeLessThan(12);
    for (const bad of [undefined, null, "", "not base64!", Buffer.alloc(10).toString("base64")]) {
      expect(decodeTones(bad)).toBeNull();
      expect(meanTone(bad)).toBeUndefined();
    }
  });
});

describe("photo tones backfill under change", () => {
  it("does not write an old image's tones onto a photo that shows another image by now", async () => {
    const store = new LocalImageStore(mkdtempSync(join(tmpdir(), "lf-tones-")));
    const photos = new MemoryPhotoRepository();
    const versions = new MemoryPhotoVersionRepository();
    const row = remotePhoto();
    const first = await versions.create({ photoId: row.id, ...imageFields(row) });
    await photos.create({ ...row, currentVersionId: first.id });
    await backfillPhotoTones({
      photos,
      versions,
      store,
      maxBytes: 1_000_000,
      lookup: async () => ["93.184.216.34"],
      fetchImpl: (async () => {
        // The admin switches the photo to another image while the first is being downloaded.
        await photos.update(row.id, { currentVersionId: "another", tones: "theirs" });
        return new Response(new Uint8Array(plain), { headers: { "content-type": "image/jpeg" } });
      }) as typeof fetch,
      sleep: async () => undefined
    });
    expect((await photos.get(row.id))!.tones).toBe("theirs");
    expect((await versions.get(first.id))!.tones).toBeTruthy();
  });
});
