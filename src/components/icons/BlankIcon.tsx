import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BlankIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 7.5h16M4 12h10" />
      <path d="M4 16.5h4M10 16.5h4M16 16.5h4" />
    </IconBase>
  );
}
