import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Sibling of PlayIcon — same box and weight, so a play/pause toggle doesn't jump. */
export default function PauseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path data-pulse d="M9 5.5v13M15 5.5v13" strokeWidth={2.5} strokeLinecap="round" />
    </IconBase>
  );
}
