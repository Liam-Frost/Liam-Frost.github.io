import { Search } from "lucide-react";
import type { InputHTMLAttributes } from "react";

import { useSiteSettings } from "../../data/useSiteSettings";
import { cx } from "../../lib/cx";
import { GlassSurface } from "../../vendor/cupertinocn/liquid-glass";
import "./glass-controls.css";

/** A search field in the same glass capsule as the site's buttons. */
export default function GlassField({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const strength = useSiteSettings()?.navigation?.refraction;
  return (
    <label className={cx("cupertino cupertino-glass glassField", className)}>
      <GlassSurface variant="regular" strength={strength} interactive={false} />
      <Search size={16} aria-hidden="true" />
      <input type="search" {...props} />
    </label>
  );
}
