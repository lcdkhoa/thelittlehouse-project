import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MatchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 9h11l-3-3" />
      <path d="M18 15H7l3 3" />
    </IconBase>
  );
}
