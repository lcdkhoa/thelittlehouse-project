import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PauseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      {/* Filled bars to match PlayIcon's filled triangle; both keep the
       [data-pulse] hook for parent-hover animation. */}
      <rect
        data-pulse
        x="7.5"
        y="5"
        width="3.5"
        height="14"
        rx="1.5"
        fill="currentColor"
        stroke="none"
      />
      <rect
        data-pulse
        x="13"
        y="5"
        width="3.5"
        height="14"
        rx="1.5"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
