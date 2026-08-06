import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function DividerIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path data-draw pathLength="24" d="M4 12h16" />
    </IconBase>
  );
}
