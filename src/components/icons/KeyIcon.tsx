import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Key — a password-gated module in the player rail (S2, D-170). */
export default function KeyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="8" cy="8" r="4" />
      <path d="m11 11 9 9M18 18l2-2M15 15l2-2" />
    </IconBase>
  );
}
