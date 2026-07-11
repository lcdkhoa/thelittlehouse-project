import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BanIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m6.5 17.5 11-11" />
    </IconBase>
  );
}
