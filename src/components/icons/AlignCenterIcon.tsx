import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function AlignCenterIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 6h16M7 12h10M5.5 18h13" />
    </IconBase>
  );
}
