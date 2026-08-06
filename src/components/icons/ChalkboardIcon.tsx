import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChalkboardIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="5" y="4" width="14" height="10" rx="1.5" />
      <path d="M7.5 14 5 20M16.5 14 19 20" />
      <path d="M18.5 9 21.5 12" />
    </IconBase>
  );
}
