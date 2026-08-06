import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function RestoreIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M21 17a9 9 0 0 0-15-6.7L3 13" />
      <path d="M3 7v6h6" />
      <circle data-dot cx="12" cy="17" r="1" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
