import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BlankIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 8h16M4 12h10" />
      <path d="M3 16h4M10 16h4M17 16h3" />
    </IconBase>
  );
}
