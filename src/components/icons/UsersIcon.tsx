import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UsersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9.5" cy="8" r="3.5" />
      <path d="M3.5 19.5a6 6 0 0 1 12 0" />
      <path d="M16 5.25a3.5 3.5 0 0 1 0 5.5" />
      <path d="M17.75 13.6a6 6 0 0 1 2.75 5.9" />
    </IconBase>
  );
}
