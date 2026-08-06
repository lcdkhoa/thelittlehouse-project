import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MinusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h14" />
    </IconBase>
  );
}
