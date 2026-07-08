import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CheckSquareIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path data-draw d="m8 12 2.5 2.5 4.5-5" />
    </IconBase>
  );
}
