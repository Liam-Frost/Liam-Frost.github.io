import { useEffect } from "react";

import { lockScroll } from "./smoothScroll";

export function useScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;

    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Smooth scrolling drives the page itself; stop it too.
    const unlock = lockScroll();

    return () => {
      document.body.style.overflow = previous;
      unlock();
    };
  }, [locked]);
}

/**
 * The lock for a layer that covers the whole window (the photo viewer). `scrollbar-gutter: stable`
 * keeps a strip at the right edge that no fixed layer can paint over, so it is released for as long
 * as the lock is held; the page keeps its width through padding instead, and fixed elements read
 * `--scroll-lock-gap` to stay where they were (photo-viewer.css).
 */
export function lockViewport() {
  const root = document.documentElement;
  const body = document.body;
  const gap = Math.max(0, window.innerWidth - root.clientWidth);
  const previous = {
    overflow: body.style.overflow,
    padding: body.style.paddingRight,
    gutter: root.style.scrollbarGutter
  };
  const basePadding = parseFloat(getComputedStyle(body).paddingRight) || 0;
  body.style.overflow = "hidden";
  root.style.scrollbarGutter = "auto";
  if (gap > 0) {
    body.style.paddingRight = `${basePadding + gap}px`;
    root.style.setProperty("--scroll-lock-gap", `${gap}px`);
  }
  const unlock = lockScroll();
  return () => {
    body.style.overflow = previous.overflow;
    body.style.paddingRight = previous.padding;
    root.style.scrollbarGutter = previous.gutter;
    root.style.removeProperty("--scroll-lock-gap");
    unlock();
  };
}
