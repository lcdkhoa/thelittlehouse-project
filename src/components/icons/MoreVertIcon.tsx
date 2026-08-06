import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MoreVertIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle data-dot cx="12" cy="5.5" r="1.35" fill="currentColor" stroke="none" />
      <circle data-dot cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
      <circle data-dot cx="12" cy="18.5" r="1.35" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
