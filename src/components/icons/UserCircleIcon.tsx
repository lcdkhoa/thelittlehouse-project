import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UserCircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="10" r="2.5" />
      <path d="M6.5 18.5a5.5 5.5 0 0 1 11 0" />
    </IconBase>
  );
}
