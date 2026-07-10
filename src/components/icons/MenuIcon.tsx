import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Hamburger — opens the player rail drawer on mobile (S2, D-170). */
export default function MenuIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </IconBase>
  );
}
