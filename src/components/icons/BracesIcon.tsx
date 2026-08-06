import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BracesIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M8.5 5a2 2 0 0 0-2 2v3a1.5 1.5 0 0 1-1.5 1.5 1.5 1.5 0 0 1 1.5 1.5v3a2 2 0 0 0 2 2" />
      <path d="M15.5 5a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 1.5 1.5 1.5 1.5 0 0 0-1.5 1.5v3a2 2 0 0 1-2 2" />
    </IconBase>
  );
}
