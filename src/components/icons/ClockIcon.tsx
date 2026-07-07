import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ClockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v4.2l2.8 1.8" />
    </IconBase>
  );
}
