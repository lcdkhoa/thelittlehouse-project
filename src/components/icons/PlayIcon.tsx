import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PlayIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      {/* Rounded triangle, balanced on its centroid rather than its bounding box. */}
      <path
        data-pulse
        d="M8 6.35a1.2 1.2 0 0 1 1.8-1.04l9.1 5.65a1.2 1.2 0 0 1 0 2.08l-9.1 5.65A1.2 1.2 0 0 1 8 17.65V6.35Z"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
