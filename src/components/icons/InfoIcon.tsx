import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Circle-i — the "info/note" callout marker (S2, D-170). */
export default function InfoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </IconBase>
  );
}
