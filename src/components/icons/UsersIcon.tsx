import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UsersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 13.5A5.5 5.5 0 0 1 20.5 18.5" />
    </IconBase>
  );
}
