import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function RotateRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.5 4.5 12.5 6.5l-1.5 3.3" />
      <path d="M11 6.5a7 7 0 1 1-6 10.5" />
    </IconBase>
  );
}
