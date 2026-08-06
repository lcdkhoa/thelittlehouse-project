import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CalendarIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="5" width="17" height="16" rx="3.5" />
      <path d="M3.5 10h17M8.5 3v4M15.5 3v4" />
    </IconBase>
  );
}
