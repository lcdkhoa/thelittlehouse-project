import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TextIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 6h16M4 12h16M4 18h10" />
    </IconBase>
  );
}
