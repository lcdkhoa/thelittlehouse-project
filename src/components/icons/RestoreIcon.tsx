import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function RestoreIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 12a8.5 8.5 0 1 1 2.5 6" />
      <path d="M6 18v3.5M6 18H2.5" />
    </IconBase>
  );
}
