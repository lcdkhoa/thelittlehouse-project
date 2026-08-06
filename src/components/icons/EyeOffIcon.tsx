import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function EyeOffIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.75 12C5.5 8 8.5 5.5 12 5.5s6.5 2.5 9.25 6.5c-2.75 4-5.75 6.5-9.25 6.5S5.5 16 2.75 12Z" />
      <circle cx="12" cy="12" r="3.25" />
      <path d="M4.5 4.5 19.5 19.5" />
    </IconBase>
  );
}
