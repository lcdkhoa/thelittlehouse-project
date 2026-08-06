import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      {/* The set's canonical tick. check-circle, check-square and clipboard-check
       reuse this shape at scale — do not draw a fourth one. */}
      <path data-draw pathLength="24" d="M4.5 12.5 9 17 19 6.5" />
    </IconBase>
  );
}
