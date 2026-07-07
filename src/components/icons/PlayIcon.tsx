import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PlayIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path data-pulse d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
