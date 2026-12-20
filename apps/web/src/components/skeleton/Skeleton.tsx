import type { CSSProperties, ReactNode } from "react";

import { cx } from "../../lib/cx";
import "../loading-skeleton.css";

/**
 * Loading placeholders. One rule keeps them true to the page: a placeholder is the real element
 * (the same grid, card and text classes, so the same columns, sizes and line heights) with bones
 * where its content will be. Nothing here lays anything out by itself; a layout that changes in
 * globals.css changes its placeholder with it. test/skeleton.test.ts holds every class used here
 * to the component it stands for.
 */

/** A shimmering block. `text` makes it one line of the surrounding text, `width` wide. */
export function Bone({
  text = false,
  width,
  className,
  style
}: {
  text?: boolean;
  width?: CSSProperties["width"];
  className?: string;
  style?: CSSProperties;
}) {
  if (text) {
    // The outer box is one line of the surrounding text, wherever it is put; the ink sits in it.
    return (
      <span className={cx("boneText", className)} style={{ ...style, width }}>
        <span className="loadingSkeleton-block boneInk" />
      </span>
    );
  }
  return <span className={cx("loadingSkeleton-block boneFill", className)} style={style} />;
}

/** Lines of text in the surrounding font: each takes exactly one line of it. */
function Lines({ widths }: { widths: CSSProperties["width"][] }) {
  return widths.map((width, index) => (
    <span key={index} className="boneLine">
      <Bone text width={width} />
    </span>
  ));
}

/**
 * A button-shaped bone. Not the `.btn` class itself: every `.btn` gets a live glass surface
 * (GlassButtons), which a placeholder must not. Its two heights are the buttons' in navigation.css.
 */
function Chip({ width, small = false }: { width: number; small?: boolean }) {
  return (
    <span className={cx("loadingSkeleton-block boneChip", small && "isSmall")} style={{ width }} />
  );
}

/** Announces the wait once; everything inside is decoration. */
export function SkeletonRegion({
  label,
  className,
  children
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx("skeletonRegion", className)} role="status" aria-busy="true">
      <span className="loadingSkeleton-label">{label}</span>
      <div className="skeletonBody" aria-hidden="true">
        {children}
      </div>
    </div>
  );
}

const times = <T,>(count: number, item: (index: number) => T) =>
  Array.from({ length: count }, (_, index) => item(index));

/* Cards: each mirrors the markup of the component named in its comment. */

/** components/MediaCard.tsx: MediaCard. */
export function MediaCardGhost({ square = false }: { square?: boolean }) {
  return (
    <div className="mediaCard">
      <div className={square ? "mediaPoster isSquare" : "mediaPoster"}>
        <Bone />
      </div>
      <div className="mediaCardBody">
        <h3 className="mediaCardTitle">
          <Lines widths={["78%"]} />
        </h3>
        <div className="mediaCardMeta">
          <span className="mediaCardSub">
            <Bone text width="3em" />
          </span>
          <Bone text width="5.5em" />
        </div>
      </div>
    </div>
  );
}

/** components/MediaCard.tsx: MediaRow. */
export function MediaRowGhost({ square = false }: { square?: boolean }) {
  return (
    <div className="mediaRow">
      <div className={square ? "mediaRowPoster isSquare" : "mediaRowPoster"}>
        <Bone />
      </div>
      <div className="mediaRowMain">
        <h3 className="mediaCardTitle">
          <Lines widths={["min(16em, 70%)"]} />
        </h3>
        <p className="mediaRowMeta">
          <Lines widths={["min(22em, 90%)"]} />
        </p>
      </div>
      <div className="mediaRowSide">
        <Bone text width="5.5em" />
        <span className="mediaRowDate">
          <Bone text width="6em" />
        </span>
      </div>
    </div>
  );
}

/** components/ProjectCard.tsx. */
export function ProjectCardGhost() {
  return (
    <div className="projectCard">
      <div className="projectCover">
        <Bone />
      </div>
      <div className="projectBody">
        <div className="projectMeta">
          <Bone text width="4.5em" />
          <Bone text width="8em" />
        </div>
        <h3 className="projectTitle">
          <Lines widths={["55%"]} />
        </h3>
        <p className="projectSummary">
          <Lines widths={["100%", "72%"]} />
        </p>
        <div className="tags">
          {[52, 68, 44].map((width) => (
            <span key={width} className="tag boneTag loadingSkeleton-block" style={{ width }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Photo shapes for a wall that is still loading: upright, wide and square, mixed like a real one. */
const PHOTO_SHAPES = ["3 / 4", "3 / 2", "1 / 1", "2 / 3", "4 / 3", "3 / 2", "3 / 4", "1 / 1"];

/** components/PhotoCard.tsx, in its masonry column. */
function PhotoCardGhost({ index }: { index: number }) {
  return (
    <div className="masonryItem">
      <div className="photoCard">
        <Bone
          className="photoImg"
          style={{ aspectRatio: PHOTO_SHAPES[index % PHOTO_SHAPES.length] }}
        />
      </div>
    </div>
  );
}

/* Sections and pages */

export function MediaGridSkeleton({
  count,
  square = false,
  className
}: {
  count: number;
  square?: boolean;
  className?: string;
}) {
  return (
    <div className={cx("mediaGrid", className)}>
      {times(count, (index) => (
        <MediaCardGhost key={index} square={square} />
      ))}
    </div>
  );
}

export function PhotoWallSkeleton({ label, count }: { label: string; count: number }) {
  return (
    <SkeletonRegion label={label}>
      <div className="masonry">
        {times(count, (index) => (
          <PhotoCardGhost key={index} index={index} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** `filters`: with the row of technology filters that pages/Projects.tsx shows above its grid. */
export function ProjectGridSkeleton({
  label,
  count,
  filters = false
}: {
  label: string;
  count: number;
  filters?: boolean;
}) {
  return (
    <SkeletonRegion label={label}>
      {filters ? (
        <div className="filters projectFilters">
          {[60, 76, 96, 68, 84].map((width, index) => (
            <Chip key={index} small width={width} />
          ))}
        </div>
      ) : null}
      <div className="projectGrid">
        {times(count, (index) => (
          <ProjectCardGhost key={index} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** pages/Collection.tsx below its title: the kind tabs, the filter row, then the entries. */
export function CollectionSkeleton({ label, view }: { label: string; view: "grid" | "list" }) {
  return (
    <SkeletonRegion label={label}>
      <div className="filters collectionTabs">
        {[84, 84, 84, 72, 72, 84, 92].map((width, index) => (
          <Chip key={index} small width={width} />
        ))}
      </div>
      <div className="filters collectionFilters">
        {[60, 60, 60].map((width, index) => (
          <Chip key={index} small width={width} />
        ))}
        <div className="collectionSelects">
          {[112, 112, 112, 60, 60].map((width, index) => (
            <Chip key={index} small width={width} />
          ))}
        </div>
      </div>
      {view === "grid" ? (
        <MediaGridSkeleton count={18} />
      ) : (
        <div className="mediaList">
          {times(8, (index) => (
            <MediaRowGhost key={index} />
          ))}
        </div>
      )}
    </SkeletonRegion>
  );
}

/** The whole collection page, for the moment before its code has arrived. */
export function CollectionPageSkeleton({
  title,
  label,
  view
}: {
  title: string;
  label: string;
  view: "grid" | "list";
}) {
  return (
    <section className="section">
      <div className="container">
        <h1 className="sectionTitle">{title}</h1>
        <CollectionSkeleton label={label} view={view} />
      </div>
    </section>
  );
}

/** components/HomeCollection.tsx below its heading: the line of numbers and the recent row. */
export function HomeCollectionSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      <p className="sectionSubtitle">
        <Lines widths={["min(30em, 90%)"]} />
      </p>
      <div className="homeBlock">
        <div className="homeBlockHead">
          <h3 className="homeBlockTitle">
            <Lines widths={["6em"]} />
          </h3>
        </div>
        <MediaGridSkeleton count={6} className="mediaGridHome isTall" />
      </div>
    </SkeletonRegion>
  );
}

/** The contact card of pages/Home.tsx. */
export function ContactSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      <div className="card contactCard">
        <p className="contactLead">
          <Lines widths={["9em"]} />
        </p>
        <p className="contactMessage">
          <Lines widths={["min(24em, 100%)"]} />
        </p>
        <span className="contactEmail">
          <Lines widths={["min(11em, 100%)"]} />
        </span>
        <div className="contactActions">
          <Chip width={108} />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** components/AboutSection.tsx below its heading: the statement. */
export function AboutSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      <figure className="manifesto">
        <blockquote>
          <p className="manifestoText sectionSubtitle">
            <Lines widths={["92%", "100%", "58%"]} />
          </p>
        </blockquote>
      </figure>
    </SkeletonRegion>
  );
}

/** The head of an entry or person in components/DetailDrawer.tsx. */
export function DrawerDetailSkeleton({
  label,
  shape = "poster"
}: {
  label: string;
  shape?: "poster" | "round";
}) {
  return (
    <SkeletonRegion label={label}>
      <div className="mediaDrawerHead">
        <div
          className={shape === "round" ? "mediaDrawerPoster isSquare isRound" : "mediaDrawerPoster"}
        >
          <Bone />
        </div>
        <div className="mediaDrawerInfo">
          <h2 className="mediaDrawerTitle">
            <Lines widths={["80%"]} />
          </h2>
          <p className="mediaRowMeta">
            <Lines widths={["45%"]} />
          </p>
          <div className="mediaDrawerFacts">
            <Bone text width="6em" />
          </div>
          <ul className="mediaDrawerList">
            <li>
              <Lines widths={["60%"]} />
            </li>
            <li>
              <Lines widths={["50%"]} />
            </li>
          </ul>
        </div>
      </div>
      <div className="mediaDrawerSection">
        <h3>
          <Lines widths={["4em"]} />
        </h3>
        <p>
          <Lines widths={["100%", "96%", "88%", "40%"]} />
        </p>
      </div>
    </SkeletonRegion>
  );
}

/** pages/ProjectDetail.tsx: the way back, the heading block, the facts and the technologies. */
export function ProjectDetailSkeleton({ label }: { label: string }) {
  return (
    <article className="section projectDetail">
      <div className="container">
        <SkeletonRegion label={label}>
          <span className="projectBack boneBlock">
            <Chip small width={112} />
          </span>
          <div className="projectMeta">
            <Bone text width="4.5em" />
            <Bone text width="8em" />
          </div>
          <h1 className="sectionTitle">
            <Lines widths={["min(12em, 80%)"]} />
          </h1>
          <p className="sectionSubtitle">
            <Lines widths={["100%", "64%"]} />
          </p>
          <dl className="projectFacts">
            {times(3, (index) => (
              <div key={index}>
                <dt>
                  <Lines widths={["4em"]} />
                </dt>
                <dd>
                  <Lines widths={["8em"]} />
                </dd>
              </div>
            ))}
          </dl>
          <div className="tags">
            {[56, 72, 48, 64, 52].map((width, index) => (
              <span key={index} className="tag boneTag loadingSkeleton-block" style={{ width }} />
            ))}
          </div>
        </SkeletonRegion>
      </div>
    </article>
  );
}

/** pages/Privacy.tsx. */
export function PrivacySkeleton({ label }: { label: string }) {
  return (
    <section className="section">
      <div className="container privacy">
        <SkeletonRegion label={label}>
          <h1 className="sectionTitle">
            <Lines widths={["5em"]} />
          </h1>
          <p className="sectionSubtitle">
            <Lines widths={["min(34em, 100%)"]} />
          </p>
          <div className="card prose">
            {times(4, (index) => (
              <section key={index}>
                <h2>
                  <Lines widths={["9em"]} />
                </h2>
                <p>
                  <Lines widths={["100%", "94%", "60%"]} />
                </p>
              </section>
            ))}
          </div>
        </SkeletonRegion>
      </div>
    </section>
  );
}
