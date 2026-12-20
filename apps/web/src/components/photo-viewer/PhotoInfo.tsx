import { getPhotoField, getPhotoTags, type Photo } from "@liam-frost/content";

import { useI18n, type Lang } from "../../lib/i18n";

const LOCALES: Record<Lang, string> = {
  zh: "zh-Hans",
  "zh-Hant": "zh-Hant",
  en: "en",
  fr: "fr",
  ja: "ja"
};

/** A photo's date in the site's language. Dates are calendar days, so no time zone moves them. */
export function formatPhotoDate(iso: string, lang: Lang) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: "medium", timeZone: "UTC" }).format(
      date
    );
  } catch {
    return iso;
  }
}

/**
 * Shutter, aperture and ISO out of the stored exposure line ("1/100 · f/4 · ISO 800", as the admin
 * fills it in from EXIF). A line with anything else in it gives null, and is then shown as it is.
 */
export function parseExposure(settings: string | undefined) {
  if (!settings) return null;
  const parts = settings
    .split(/\s*[·•,|，、]\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const found: { shutter: string | null; aperture: string | null; iso: string | null } = {
    shutter: null,
    aperture: null,
    iso: null
  };
  for (const part of parts) {
    const iso = part.match(/^ISO\s*(\d+)$/i);
    const aperture = part.match(/^[fƒ]\s*\/?\s*(\d+(?:\.\d+)?)$/i);
    const shutter = part.match(/^(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)\s*(?:s|sec|秒|″|")?$/i);
    if (iso && !found.iso) found.iso = `ISO ${iso[1]}`;
    else if (aperture && !found.aperture) found.aperture = `ƒ/${aperture[1]}`;
    else if (shutter && !found.shutter) found.shutter = `${shutter[1]} s`;
    else return null;
  }
  return found.shutter || found.aperture || found.iso ? found : null;
}

/** Title, place and date, tags, then the equipment. Whatever a photo lacks leaves no gap. */
export default function PhotoInfo({ photo, titleId }: { photo: Photo; titleId: string }) {
  const { lang, t } = useI18n();
  const title = getPhotoField(photo.title, lang);
  const location = getPhotoField(photo.location, lang);
  const description = getPhotoField(photo.description, lang);
  const date = formatPhotoDate(photo.date, lang);
  const tags = getPhotoTags(photo.tags, lang).filter(Boolean);
  const exposure = parseExposure(photo.settings);
  const cells = exposure
    ? [
        { key: "photo.meta.shutter" as const, value: exposure.shutter },
        { key: "photo.meta.aperture" as const, value: exposure.aperture },
        { key: "photo.meta.iso" as const, value: exposure.iso }
      ].filter((cell) => cell.value)
    : [];
  const rawSettings = !exposure && photo.settings ? photo.settings : "";
  const technical = Boolean(photo.camera || photo.lens || cells.length || rawSettings);

  return (
    <>
      <h2 className="pvInfoTitle" id={titleId}>
        {title}
      </h2>
      {location || date ? (
        <p className="pvInfoPlace">
          {location ? <span>{location}</span> : null}
          {date ? <time dateTime={photo.date}>{date}</time> : null}
        </p>
      ) : null}
      {description ? <p className="pvInfoText">{description}</p> : null}
      {tags.length ? (
        <ul className="pvInfoTags">
          {tags.map((tag) => (
            <li key={tag}># {tag}</li>
          ))}
        </ul>
      ) : null}
      {technical ? (
        <>
          <hr className="pvInfoRule" />
          {photo.camera ? (
            <p className="pvInfoCamera" aria-label={`${t("photo.meta.camera")}: ${photo.camera}`}>
              {photo.camera}
            </p>
          ) : null}
          {photo.lens ? (
            <p className="pvInfoLens" aria-label={`${t("photo.meta.lens")}: ${photo.lens}`}>
              {photo.lens}
            </p>
          ) : null}
          {cells.length ? (
            <dl className="pvInfoExposure">
              {cells.map((cell) => (
                <div key={cell.key}>
                  <dt>{t(cell.key)}</dt>
                  <dd>{cell.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {rawSettings ? <p className="pvInfoLens">{rawSettings}</p> : null}
        </>
      ) : null}
    </>
  );
}
