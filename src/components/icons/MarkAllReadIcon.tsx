import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MarkAllReadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 12.5 6.5 15 12.5 9" />
      <path d="M8.5 12.5 11.5 15 17.5 9" />
    </IconBase>
  );
}
