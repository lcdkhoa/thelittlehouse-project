import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ImageIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="4.5" width="18" height="15" rx="3.5" />
      <circle data-dot cx="8.75" cy="9.5" r="1.35" fill="currentColor" stroke="none" />
      <path d="M3.9 16.5 8 12.4a1.5 1.5 0 0 1 2.1 0l2.85 2.85 1.95-1.95a1.5 1.5 0 0 1 2.1 0l3.1 3.1" />
    </IconBase>
  );
}
