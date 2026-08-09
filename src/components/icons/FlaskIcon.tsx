import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FlaskIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.5 3v5.5L5 17a2.5 2.5 0 0 0 2.2 3.5h9.6A2.5 2.5 0 0 0 19 17l-4.5-8.5V3" />
      <path d="M8 3h8" />
      <path d="M7 14.5h10" />
    </IconBase>
  );
}
