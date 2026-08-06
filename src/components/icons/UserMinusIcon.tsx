import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UserMinusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9.25" cy="8" r="3.5" />
      <path d="M3 19.5a6.25 6.25 0 0 1 12.5 0" />
      <path d="M16 12h6" />
    </IconBase>
  );
}
