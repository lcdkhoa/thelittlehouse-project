import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function RotateLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14.5 4.5 11.5 6.5l1.5 3.3" />
      <path d="M13 6.5a7 7 0 1 0 6 10.5" />
    </IconBase>
  );
}
