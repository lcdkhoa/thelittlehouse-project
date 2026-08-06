import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function LockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="10.5" width="16" height="10" rx="3" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
      <circle data-dot cx="12" cy="15.5" r="1.35" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
