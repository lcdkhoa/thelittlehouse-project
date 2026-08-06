import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SwapHorizontalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 9h12M13.5 5.5 17 9l-3.5 3.5" />
      <path d="M19 15H7M10.5 11.5 7 15l3.5 3.5" />
    </IconBase>
  );
}
