import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CheckSquareIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path data-draw pathLength="24" d="M7.5 12.5 10.5 15 16.5 9" />
    </IconBase>
  );
}
