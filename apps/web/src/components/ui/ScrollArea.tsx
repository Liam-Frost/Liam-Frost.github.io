import { ScrollArea as Primitive } from "@base-ui/react/scroll-area";
import type { ComponentProps, ReactNode, Ref } from "react";

import { cx } from "../../lib/cx";
import "./glass-controls.css";

/**
 * A box that scrolls with the site's own scrollbar in place of the browser's: a thin line at rest,
 * a full thumb while the pointer is on it or dragging it. `className` is the outer box, which must
 * have a bounded height; `viewportClassName` is the part that scrolls and takes the padding.
 */
export default function ScrollArea({
  className,
  viewportClassName,
  viewportRef,
  viewport,
  children,
  ...props
}: Omit<ComponentProps<typeof Primitive.Root>, "className"> & {
  className?: string;
  viewportClassName?: string;
  viewportRef?: Ref<HTMLDivElement>;
  /** Renders the scrolling element as another component (a listbox, say). */
  viewport?: ComponentProps<typeof Primitive.Viewport>["render"];
  children: ReactNode;
}) {
  return (
    <Primitive.Root className={cx("scrollArea", className)} {...props}>
      <Primitive.Viewport
        ref={viewportRef}
        render={viewport}
        className={cx("scrollAreaViewport", viewportClassName)}
      >
        {children}
      </Primitive.Viewport>
      <Primitive.Scrollbar className="scrollAreaBar" orientation="vertical">
        <Primitive.Thumb className="scrollAreaThumb" />
      </Primitive.Scrollbar>
    </Primitive.Root>
  );
}
