import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ArrowIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h13M13 6l6 6-6 6" />
    </IconBase>
  );
}
