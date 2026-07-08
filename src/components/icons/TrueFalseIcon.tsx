import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TrueFalseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="8" width="18" height="8" rx="4" />
      <circle cx="16" cy="12" r="2.5" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
