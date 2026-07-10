import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SendIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M21 4 3 11l7 3 3 7 8-17Z" />
      <path d="M10 14 21 4" />
    </IconBase>
  );
}
