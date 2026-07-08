import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function RestoreIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 12a8 8 0 1 1 2.3 5.6" />
      <path d="M4 20v-4h4" />
    </IconBase>
  );
}
