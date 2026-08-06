import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HourglassIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6.5 3.5h11M6.5 20.5h11" />
      <path d="M7.5 3.5c0 4.5 4.5 6 4.5 8.5s-4.5 4-4.5 8.5" />
      <path d="M16.5 3.5c0 4.5-4.5 6-4.5 8.5s4.5 4 4.5 8.5" />
    </IconBase>
  );
}
