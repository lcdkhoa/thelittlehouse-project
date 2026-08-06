import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function RadioDotIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <circle data-dot cx="12" cy="12" r="3.25" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
