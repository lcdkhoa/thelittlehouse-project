import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
    </IconBase>
  );
}
