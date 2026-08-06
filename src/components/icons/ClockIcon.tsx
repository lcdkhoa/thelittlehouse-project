import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ClockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5V12l3.25 2" />
    </IconBase>
  );
}
