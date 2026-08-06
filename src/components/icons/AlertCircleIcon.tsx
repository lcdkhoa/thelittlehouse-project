import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function AlertCircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 9.5v4.25" />
      <circle data-dot cx="12" cy="17.05" r="1.15" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
