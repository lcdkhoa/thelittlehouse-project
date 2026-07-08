import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ImageIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m4 18 5-5 3 3 3-2 5 4" />
    </IconBase>
  );
}
