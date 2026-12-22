import { useLayoutEffect, useState, type ComponentPropsWithRef } from "react";
import "./loading-skeleton.css";

/** A transparent pixel: lets a failed <img> keep its box and paint the placeholder behind it. */
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

/**
 * An <img> that keeps its dimensions and layout while its pixels arrive, and shows the site's one
 * "image unavailable" placeholder when they never do, instead of the browser's broken-image icon
 * and alt text. A caller that has another address to try changes `src` in `onError`; the
 * placeholder is only for the address that is still there after it failed.
 */
export default function LoadingImage({
  className,
  onLoad,
  onError,
  ...props
}: ComponentPropsWithRef<"img">) {
  const address = `${props.src ?? ""}\n${props.srcSet ?? ""}`;
  const [pending, setPending] = useState(true);
  const [failedAddress, setFailedAddress] = useState<string | null>(null);
  const failed = failedAddress === address;
  useLayoutEffect(() => setPending(true), [props.src]);
  return (
    <img
      {...props}
      {...(failed ? { src: BLANK, srcSet: undefined, sizes: undefined } : null)}
      data-image-failed={failed || undefined}
      className={[
        className,
        pending && !failed ? "loadingSkeleton-image" : "",
        failed ? "imageFailed" : ""
      ]
        .filter(Boolean)
        .join(" ")}
      onLoad={(event) => {
        // The placeholder's own pixel is not the picture the caller asked for.
        if (failed) return;
        setPending(false);
        onLoad?.(event);
      }}
      onError={(event) => {
        if (failed) return;
        setPending(false);
        setFailedAddress(address);
        onError?.(event);
      }}
    />
  );
}

/** The same placeholder for a box whose image is known to be unavailable before it is asked for. */
export function ImageFailed({ className, label }: { className?: string; label?: string }) {
  return (
    <span
      className={[className, "imageFailed"].filter(Boolean).join(" ")}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
