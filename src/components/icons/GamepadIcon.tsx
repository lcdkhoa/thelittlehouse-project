import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GamepadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="2.5" y="8" width="19" height="9" rx="3.5" />
      <path d="M6.5 10.5v3M5 12h3" />
      <circle data-dot cx="15.5" cy="10.8" r="1.3" fill="currentColor" stroke="none" />
      <circle data-dot cx="18.5" cy="13.2" r="1.3" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
