import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

import { useSiteSettings } from "../../data/useSiteSettings";
import { cx } from "../../lib/cx";
import { GlassSurface } from "../../vendor/cupertinocn/liquid-glass";
import ScrollArea from "./ScrollArea";
import "./glass-controls.css";

export type GlassSelectOption = { value: string; label: string };

/**
 * The site's select: a glass capsule like its buttons, opening a glass list below it. Keyboard and
 * screen reader behaviour come from Base UI's listbox.
 */
export default function GlassSelect({
  value,
  onChange,
  options,
  label,
  small = false,
  className
}: {
  value: string;
  onChange: (value: string) => void;
  options: GlassSelectOption[];
  /** Accessible name. */
  label: string;
  small?: boolean;
  className?: string;
}) {
  const strength = useSiteSettings()?.navigation?.refraction;
  return (
    <Select.Root
      items={options}
      value={value}
      onValueChange={(next) => next !== null && onChange(next)}
      modal={false}
    >
      <Select.Trigger
        aria-label={label}
        className={cx("cupertino cupertino-glass glassSelect", small && "isSmall", className)}
      >
        <GlassSurface variant="regular" strength={strength} />
        <Select.Value className="glassSelectValue" />
        <Select.Icon className="glassSelectIcon">
          <ChevronDown size={16} aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          className="glassScope glassSelectPositioner"
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          alignItemWithTrigger={false}
        >
          <Select.Popup className="cupertino cupertino-glass glassSelectPopup">
            <GlassSurface variant="opaque" interactive={false} />
            <ScrollArea
              className="glassSelectScroll"
              viewportClassName="glassSelectList"
              viewport={<Select.List />}
            >
              {options.map((option) => (
                <Select.Item key={option.value} value={option.value} className="glassSelectItem">
                  <Select.ItemIndicator className="glassSelectCheck">
                    <Check size={15} aria-hidden="true" />
                  </Select.ItemIndicator>
                  <Select.ItemText>{option.label}</Select.ItemText>
                </Select.Item>
              ))}
            </ScrollArea>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
