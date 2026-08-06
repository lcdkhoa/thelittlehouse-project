import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function StrikethroughIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15.5 6.5H10a2.5 2.5 0 0 0 0 5h4a2.5 2.5 0 0 1 0 5H8" />
      <path d="M5 11.5h14" />
    </IconBase>
  );
}
