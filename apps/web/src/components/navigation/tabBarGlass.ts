import type { SiteSettingsGroups } from "@liam-frost/shared";
import { useLayoutEffect, useRef, type RefObject } from "react";

/** How long the lens takes to travel between two items; the stylesheet's spring is 420ms. */
export const LENS_MOVE_MS = 440;

/**
 * The glass of the site's tab bar as the admin configured it. Every bar built on TabBarList (the
 * navigation, the photo viewer's bars) passes these, so they are one material.
 */
export function tabBarGlass(settings: SiteSettingsGroups["navigation"]) {
  const { refraction } = settings;
  return {
    variant: settings.glass,
    strength: refraction,
    lensStrength: 0.9 * refraction,
    lensRim: Math.min(0.6, 0.3 + Math.max(0, refraction - 1) * 0.25)
  };
}

/**
 * A short stretch and settle whenever the selection moves, on top of the lens' spring. While it
 * travels the lens is bare glass over the real icons, which stay where they are
 * (`data-lens-moving`, styled in navigation.css).
 */
export function useLensTravel(root: RefObject<HTMLElement | null>, active: string | null) {
  const previous = useRef(active);
  useLayoutEffect(() => {
    if (previous.current === active) return;
    previous.current = active;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const list = root.current?.querySelector("[data-slot=tab-bar-list]");
    list?.setAttribute("data-lens-moving", "");
    const timer = window.setTimeout(() => list?.removeAttribute("data-lens-moving"), LENS_MOVE_MS);
    list?.querySelector(":scope > .cupertino-tab-indicator")?.animate(
      [
        { "--lens-stretch": "0px", "--lens-squash": "0px" },
        { "--lens-stretch": "15px", "--lens-squash": "3px", offset: 0.34 },
        { "--lens-stretch": "-3px", "--lens-squash": "-1px", offset: 0.72 },
        { "--lens-stretch": "0px", "--lens-squash": "0px" }
      ],
      { duration: LENS_MOVE_MS, easing: "ease-out" }
    );
    return () => window.clearTimeout(timer);
  }, [active, root]);
}
