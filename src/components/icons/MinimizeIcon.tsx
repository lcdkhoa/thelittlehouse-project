import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MinimizeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 9H7a2 2 0 0 0 2-2V3.5M20.5 9H17a2 2 0 0 1-2-2V3.5M3.5 15H7a2 2 0 0 1 2 2v3.5M20.5 15H17a2 2 0 0 0-2 2v3.5" />
    </IconBase>
  );
}
