import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ListCheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 6h11M9 12h11M9 18h8" />
      <path d="M2.5 12.8 5 15 8.5 8.5" />
    </IconBase>
  );
}
