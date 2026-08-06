import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CancelCircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 8.5 15.5 15.5M15.5 8.5 8.5 15.5" />
    </IconBase>
  );
}
