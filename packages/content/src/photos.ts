import type { LocalizedString, Lang } from "./types";

type L = Partial<LocalizedString>;

// Photo with localized fields
export type Photo = {
  id: string;
  title: L;
  date: string; // ISO date string
  category: L;
  location?: L;
  camera?: string;
  lens?: string;
  settings?: string;
  description?: L;
  tags: L[];
  /** Display URL: an external URL, or the largest generated size for uploaded photos. */
  src: string;
  alt: L;
  width: number;
  height: number;
  /** Shown in the home page "featured" section. */
  featured?: boolean;
  /** Generated sizes for uploaded photos, smallest first. Absent for external (Flickr) photos. */
  variants?: PhotoVariant[];
};

export type PhotoVariant = {
  width: number;
  height: number;
  url: string;
};

// Helper to get localized string from Photo field
export function getPhotoField(value: L | undefined, lang: Lang): string {
  if (!value) return "";
  if (lang === "zh-Hant" && !value["zh-Hant"]) {
    return value.zh ?? value.en ?? "";
  }
  return value[lang] ?? value.en ?? value.zh ?? "";
}

// Helper to get localized tags
export function getPhotoTags(tags: L[], lang: Lang): string[] {
  return tags.map((t) => getPhotoField(t, lang));
}
