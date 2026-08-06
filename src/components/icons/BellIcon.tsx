import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BellIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M17.5 8.5a5.5 5.5 0 1 0-11 0L4.5 16h15L17.5 8.5" />
      <path d="M14.3 18.5a2.3 2.3 0 0 1-4.6 0" />
    </IconBase>
  );
}
