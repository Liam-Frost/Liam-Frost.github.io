import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";

import PhotoCard from "../components/PhotoCard";
import PhotoViewer from "../components/photo-viewer/PhotoViewer";
import Reveal from "../components/Reveal";
import { PhotoWallSkeleton } from "../components/skeleton/Skeleton";
import GlassField from "../components/ui/GlassField";
import GlassSelect from "../components/ui/GlassSelect";
import { getPhotoField, getPhotoTags, type Photo } from "@liam-frost/content";
import { usePhotos } from "../data/usePhotos";
import { cx } from "../lib/cx";
import { useI18n, type Lang } from "../lib/i18n";

type SortMode = "new" | "old";

function categoryKey(photo: Photo) {
  return getPhotoField(photo.category, "en");
}

function sortByDate(mode: SortMode, list: Photo[], lang: Lang) {
  const factor = mode === "new" ? -1 : 1;
  return [...list].sort((a, b) => {
    const da = new Date(a.date).getTime();
    const db = new Date(b.date).getTime();
    if (Number.isNaN(da) || Number.isNaN(db)) return 0;
    if (da === db) return getPhotoField(a.title, lang).localeCompare(getPhotoField(b.title, lang));
    return (da - db) * factor;
  });
}

/** The thumbnail of a photo in the gallery, for the viewer to open from and close into. */
function thumbnailOf(id: string) {
  return document.querySelector<HTMLElement>(
    `.photoCard[data-photo-id="${CSS.escape(id)}"] .photoImg`
  );
}

export default function PortfolioPage() {
  const { lang, t } = useI18n();
  const { photos, status } = usePhotos();

  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get("photo");

  const ALL = "__all__";

  // Filter by a language-independent key so the selection survives a language switch.
  const categories = useMemo(() => {
    const labels = new Map<string, string>();
    for (const p of photos) labels.set(categoryKey(p), getPhotoField(p.category, lang));
    const sorted = Array.from(labels, ([key, label]) => ({ key, label })).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
    return [{ key: ALL, label: t("skills.filterAll") }, ...sorted];
  }, [photos, lang, t]);

  const [category, setCategory] = useState<string>(ALL);
  const [query, setQuery] = useState<string>("");
  const [sort, setSort] = useState<SortMode>("new");
  // Once the visitor filters, searches or sorts, the photos that come in are shown at once: the
  // reveal is for arriving at the page, not for every change of the results.
  const [refined, setRefined] = useState(false);

  const sortedAll = useMemo(() => sortByDate(sort, photos, lang), [sort, photos, lang]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    return sortByDate(
      sort,
      photos.filter((p) => {
        if (category !== ALL && categoryKey(p) !== category) return false;
        const cat = getPhotoField(p.category, lang);
        if (!q) return true;

        const haystack = [
          getPhotoField(p.title, lang),
          cat,
          getPhotoField(p.location, lang),
          getPhotoTags(p.tags, lang).join(" ")
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      }),
      lang
    );
  }, [category, query, sort, photos, lang]);

  const openPhoto = useMemo(() => {
    if (!openId) return null;
    return photos.find((p) => p.id === openId) ?? null;
  }, [openId, photos]);

  const navList = useMemo(() => {
    if (!openPhoto) return filtered;
    const inFiltered = filtered.some((p) => p.id === openPhoto.id);
    return inFiltered ? filtered : sortedAll;
  }, [filtered, openPhoto, sortedAll]);

  const open = (id: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("photo", id);
    setSearchParams(next, { replace: false });
  };

  // Moving through photos inside the viewer replaces the entry, so Back leaves the viewer.
  const show = (id: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("photo", id);
    setSearchParams(next, { replace: true });
  };

  const close = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("photo");
    setSearchParams(next, { replace: true });
  };

  const reset = () => {
    setRefined(true);
    setCategory(ALL);
    setQuery("");
    setSort("new");
  };

  return (
    <section className="section">
      <div className="container">
        <Reveal intensity="subtle">
          <h1 className="sectionTitle">{t("portfolio.title")}</h1>
        </Reveal>

        <div className="toolbar" aria-label="Gallery controls">
          <div className="toolbarRow">
            <div className="filters" aria-label="Categories">
              {categories.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={cx("btn", c.key === category ? "btnSoft" : "btnGhost")}
                  onClick={() => {
                    setRefined(true);
                    setCategory(c.key);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <GlassField
                value={query}
                onChange={(e) => {
                  setRefined(true);
                  setQuery(e.target.value);
                }}
                placeholder={t("portfolio.search")}
                aria-label={t("portfolio.search")}
              />

              <GlassSelect
                value={sort}
                onChange={(value) => {
                  setRefined(true);
                  setSort(value as SortMode);
                }}
                label="Sort"
                options={[
                  { value: "new", label: t("portfolio.sort.new") },
                  { value: "old", label: t("portfolio.sort.old") }
                ]}
              />
            </div>
          </div>

          <div className="toolbarRow">
            <span className="hint">{t("portfolio.count", { count: filtered.length })}</span>
            <button className="btn btnGhost btnSmall" type="button" onClick={reset}>
              {t("common.reset")}
            </button>
          </div>
        </div>

        {status === "offline" && <p role="status">{t("portfolio.unavailable")}</p>}
        {status === "ready" && photos.length === 0 && <p>{t("portfolio.empty")}</p>}
        {status === "loading" && <PhotoWallSkeleton label={t("common.loading")} count={12} />}
        <div className="masonry" aria-label="Photo gallery">
          {filtered.map((p, idx) => (
            <div key={p.id} className="masonryItem">
              <Reveal after stagger instant={refined}>
                <PhotoCard photo={p} onOpen={open} priority={idx < 4} />
              </Reveal>
            </div>
          ))}
        </div>

        {openPhoto ? (
          <PhotoViewer
            photos={navList}
            photoId={openPhoto.id}
            onNavigate={show}
            onClose={close}
            getOrigin={thumbnailOf}
          />
        ) : null}
      </div>
    </section>
  );
}
