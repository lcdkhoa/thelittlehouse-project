import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Maximize (corner arrows out) — enter the player's focus mode (S2, D-170). */
export default function MaximizeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 4H4v5M20 9V4h-5M4 15v5h5M15 20h5v-5" />
    </IconBase>
  );
}
