import type { SiteSettingsGroups } from "@liam-frost/shared";
import { Code2, Heart, House, Images, type LucideIcon } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent
} from "react";
import { Link, useLocation } from "react-router";

import { useI18n } from "../../lib/i18n";
import { scrollToTop } from "../../lib/smoothScroll";
import { useBackdropTone } from "../../lib/useBackdropTone";
import { tabBarGlass, useLensTravel } from "./tabBarGlass";
import { useScrollAdaptive } from "./useScrollAdaptive";
import { isPlainClick, leaveMissingPage } from "./goHome";
import { TabBar, TabBarList, TabBarTrigger } from "../../vendor/cupertinocn/tab-bar";

/** The site's four top-level routes, as in the header. */
const TABS: {
  to: string;
  label: "nav.home" | "nav.projects" | "nav.collection" | "nav.portfolio";
  Icon: LucideIcon;
}[] = [
  { to: "/", label: "nav.home", Icon: House },
  { to: "/projects", label: "nav.projects", Icon: Code2 },
  { to: "/collection", label: "nav.collection", Icon: Heart },
  { to: "/portfolio", label: "nav.portfolio", Icon: Images }
];

function activeTab(pathname: string) {
  if (pathname === "/") return "/";
  return TABS.find((tab) => tab.to !== "/" && pathname.startsWith(tab.to))?.to ?? null;
}

const noop = () => {};
const RESIZE_MS = 420;
/** Forgives a pointer that slips off the edge of the bar for a moment. */
const HOVER_LEAVE_MS = 140;

export default function SiteTabBar({ settings }: { settings: SiteSettingsGroups["navigation"] }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const active = activeTab(pathname);
  const adaptive = useScrollAdaptive(settings.tabBarMode === "adaptive", pathname);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [hovered, setHovered] = useState(false);
  const hoverTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  const shrunk =
    settings.tabBarMode === "adaptive"
      ? adaptive
      : settings.tabBarMode === "hover"
        ? !hovered
        : false;
  const collapsed = shrunk && !keyboardFocus;
  const root = useRef<HTMLElement>(null);

  // A short stretch and settle whenever the selection moves, on top of the lens' spring.
  useLensTravel(root, active);
  // The marks take the other ink, or a veil, only where the theme's own would be lost.
  useBackdropTone(root, { variant: settings.glass });

  // While the bar changes size the lens tracks it directly instead of re-springing every frame.
  const showLabels = settings.showLabels && !collapsed;
  const shape = `${collapsed}:${showLabels}`;
  const lastShape = useRef(shape);
  // Before paint: the first frame of the resize must already follow the bar directly.
  useLayoutEffect(() => {
    if (lastShape.current === shape) return;
    lastShape.current = shape;
    const element = root.current;
    element?.setAttribute("data-resizing", "");
    const timer = window.setTimeout(() => element?.removeAttribute("data-resizing"), RESIZE_MS);
    return () => window.clearTimeout(timer);
  }, [shape]);

  // Mouse only: a touch has no hover, so on touch screens Hover mode stays compact.
  const onPointerEnter = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(hoverTimer.current);
    setHovered(true);
  };
  const onPointerLeave = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHovered(false), HOVER_LEAVE_MS);
  };

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    // The drag gesture focuses the chosen tab from script; only real keyboard focus counts.
    if (event.target.matches(":focus-visible") && !event.target.closest("[data-pointer-focus]"))
      setKeyboardFocus(true);
  };
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false);
  };

  // Tapping the current page goes back to its top; the scroll manager ignores a same-URL navigation.
  const onTabClick = (event: MouseEvent, to: string) => {
    if (to === "/" && leaveMissingPage(event)) return;
    if (to === pathname && isPlainClick(event)) scrollToTop(true);
  };

  const items = TABS.map(({ to, label, Icon }) => (
    <TabBarTrigger
      key={to}
      value={to}
      nativeButton={false}
      render={<Link to={to} draggable={false} />}
      role={undefined}
      aria-selected={undefined}
      aria-current={active === to ? "page" : undefined}
      tabIndex={0}
      onClick={(event) => onTabClick(event, to)}
    >
      <Icon aria-hidden="true" />
      <span className="siteTabLabel">{t(label)}</span>
    </TabBarTrigger>
  ));

  return (
    <nav
      ref={root}
      className="siteTabDock"
      aria-label="Primary"
      data-collapsed={collapsed || undefined}
      data-labels={showLabels ? undefined : "off"}
      style={{ "--tabbar-index": TABS.findIndex((tab) => tab.to === active) } as CSSProperties}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <TabBar value={active} onValueChange={noop} className="siteTabBar">
        <TabBarList className="siteTabGlass" {...tabBarGlass(settings)}>
          {items}
        </TabBarList>
      </TabBar>
    </nav>
  );
}
