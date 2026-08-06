import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function AlignLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 6h16M4 12h10M4 18h13" />
    </IconBase>
  );
}
