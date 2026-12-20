import type { SiteSettingsGroups } from "@liam-frost/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { cx } from "../../lib/cx";
import { useBackdropTone } from "../../lib/useBackdropTone";
import { TabBar, TabBarList, TabBarTrigger } from "../../vendor/cupertinocn/tab-bar";
import { tabBarGlass, useLensTravel } from "../navigation/tabBarGlass";

export type GlassBarItem =
  | {
      value: string;
      /** Accessible name; `title` adds the hint shown on hover (the shortcut). */
      label: string;
      title?: string;
      content: ReactNode;
      onSelect: () => void;
      disabled?: boolean;
      /** For a toggle: its state. */
      pressed?: boolean;
      className?: string;
    }
  | { separator: string };

const noop = () => {};

/**
 * A bar of actions in the same glass as the site's tab bar: the same capsule, rim light and
 * selection lens (vendor TabBarList), with buttons in place of links. The lens rests on `selected`
 * and, with `follow`, goes to the button under the mouse; with neither it fades out.
 */
export default function GlassBar({
  items,
  selected,
  follow = false,
  label,
  navigation,
  className
}: {
  items: GlassBarItem[];
  selected: string | null;
  follow?: boolean;
  label: string;
  navigation: SiteSettingsGroups["navigation"];
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const target = (follow ? hovered : null) ?? selected;
  // The lens keeps its last place while hidden, so the icon under it is never left blank.
  const [resting, setResting] = useState(target);
  if (target !== null && target !== resting) setResting(target);
  // Shown one frame after it has a place, so it appears there instead of sliding in from the last one.
  const lit = target !== null;
  const [visible, setVisible] = useState(lit);
  useEffect(() => {
    if (!lit) {
      setVisible(false);
      return;
    }
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, [lit]);
  useLensTravel(root, visible ? resting : null);
  useBackdropTone(root, { variant: navigation.glass });

  return (
    <div
      ref={root}
      className={cx("glassBar", className)}
      data-lens={visible ? "on" : "off"}
      onPointerLeave={() => setHovered(null)}
    >
      <TabBar value={resting} onValueChange={noop}>
        <TabBarList
          className="glassBarGlass"
          {...tabBarGlass(navigation)}
          role="toolbar"
          aria-label={label}
        >
          {items.map((item) =>
            "separator" in item ? (
              <span key={item.separator} className="glassBarDivider" aria-hidden="true" />
            ) : (
              <TabBarTrigger
                key={item.value}
                value={item.value}
                className={item.className}
                role={undefined}
                aria-selected={undefined}
                aria-label={item.label}
                aria-pressed={item.pressed}
                title={item.title ?? item.label}
                tabIndex={0}
                disabled={item.disabled}
                onClick={item.onSelect}
                // A touch has no hover: the lens would stay where the finger last was.
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse" && !item.disabled) setHovered(item.value);
                }}
              >
                {item.content}
              </TabBarTrigger>
            )
          )}
        </TabBarList>
      </TabBar>
    </div>
  );
}
