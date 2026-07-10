import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Calendar — a schedule-gated module (opens-at / closed-at) in the player (S2, D-170). */
export default function CalendarIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M4 9h16M9 3v4M15 3v4" />
    </IconBase>
  );
}
