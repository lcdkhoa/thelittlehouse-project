import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function AspectRatioIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 9V6a2 2 0 0 1 2-2h3" />
      <path d="M20 15v3a2 2 0 0 1-2 2h-3" />
    </IconBase>
  );
}
