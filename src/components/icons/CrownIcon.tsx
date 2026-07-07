import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CrownIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 18h16M4 18 3 8l5 4 4-7 4 7 5-4-1 10" />
    </IconBase>
  );
}
