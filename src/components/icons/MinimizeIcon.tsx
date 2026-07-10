import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Minimize (corner arrows in) — exit the player's focus mode (S2, D-170). */
export default function MinimizeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5" />
    </IconBase>
  );
}
