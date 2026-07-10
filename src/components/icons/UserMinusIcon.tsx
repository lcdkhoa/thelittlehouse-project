import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UserMinusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="M15 11.5h6" />
    </IconBase>
  );
}
