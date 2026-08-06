import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CheckCircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path data-draw pathLength="24" d="M7.5 12.5 10.5 15 16.5 9" />
    </IconBase>
  );
}
