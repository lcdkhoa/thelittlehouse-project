import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function InfoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11.25v5" />
      <circle data-dot cx="12" cy="8.15" r="1.15" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
