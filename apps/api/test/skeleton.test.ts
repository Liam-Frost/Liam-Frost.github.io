import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const web = join(dirname(fileURLToPath(import.meta.url)), "../../web/src");
const read = (path: string) => readFileSync(join(web, path), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(join(web, dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]
  );

const skeleton = read("components/skeleton/Skeleton.tsx");
const sources = walk(".").filter((file) => /\.tsx$/.test(file));
/** Class names written in the file as string literals, in `className` or passed to `cx`. */
const classesOf = (source: string) =>
  new Set(
    [...source.matchAll(/"([^"\n]*)"/g)]
      .flatMap((match) => match[1].split(/\s+/))
      .filter((name) => /^[a-zA-Z][\w-]*$/.test(name))
  );

/** The bones' own classes; every other class in the skeletons must belong to a real element. */
const BONES = new Set([
  "loadingSkeleton-block",
  "loadingSkeleton-label",
  "skeletonRegion",
  "skeletonBody",
  "boneText",
  "boneInk",
  "boneFill",
  "boneLine",
  "boneChip",
  "boneTag",
  "boneBlock",
  "isSmall"
]);

describe("loading placeholders follow the real layout", () => {
  it("uses only layout classes that the real components use", () => {
    const real = new Set(
      sources
        .filter((file) => !file.includes("skeleton/"))
        .flatMap((file) => [...classesOf(read(file))])
    );
    const layout = [...skeleton.matchAll(/className=(?:"([^"]*)"|\{[^}]*\})/g)]
      .flatMap((match) => [...(match[1] ?? match[0]).matchAll(/[a-zA-Z][\w-]*/g)])
      .map((match) => match[0])
      .filter((name) => /^[a-z][A-Za-z]+$/.test(name) && !BONES.has(name));
    const known = new Set([
      ...real,
      "className",
      "cx",
      "square",
      "shape",
      "round",
      "small",
      "text"
    ]);
    expect([...new Set(layout)].filter((name) => !known.has(name))).toEqual([]);
  });

  it("styles no layout of its own", () => {
    const css = read("components/loading-skeleton.css");
    // Grids and columns belong to the real elements; a placeholder that sets them drifts away.
    expect(css).not.toMatch(/grid-template|columns:|aspect-ratio/);
  });

  it("leaves no generic placeholder in the public site", () => {
    const users = sources.filter((file) => /LoadingSkeleton\b/.test(read(file)));
    expect(users).toEqual([]);
  });
});
