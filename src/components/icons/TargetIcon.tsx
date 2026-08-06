import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TargetIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.75" />
      <circle data-dot cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
