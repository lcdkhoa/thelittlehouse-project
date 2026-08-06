import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HelpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M9.4 9.6a3 3 0 0 1 5.3.9c0 1.8-2.7 2.2-2.7 3.7v.4" />
      <circle data-dot cx="12" cy="17.1" r="1.15" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
