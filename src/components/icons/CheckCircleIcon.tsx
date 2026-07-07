import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CheckCircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path data-draw d="m8.5 12 2.4 2.4L16 9" />
    </IconBase>
  );
}
