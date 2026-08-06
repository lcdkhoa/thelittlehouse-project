import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MatchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 9h11m-3-3 3 3-3 3" />
      <path d="M19.5 15H8.5m3-3-3 3 3 3" />
    </IconBase>
  );
}
