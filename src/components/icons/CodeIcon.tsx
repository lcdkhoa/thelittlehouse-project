import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CodeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 6.5 3.5 12 9 17.5M15 6.5 20.5 12 15 17.5" />
    </IconBase>
  );
}
