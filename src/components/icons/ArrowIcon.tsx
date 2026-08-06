import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ArrowIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5" />
    </IconBase>
  );
}
