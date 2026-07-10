import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MoreVertIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="5" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="12" cy="19" r="1.4" />
    </IconBase>
  );
}
