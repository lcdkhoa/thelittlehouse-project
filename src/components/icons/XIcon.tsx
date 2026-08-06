import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function XIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5.5 5.5 18.5 18.5M18.5 5.5 5.5 18.5" />
    </IconBase>
  );
}
