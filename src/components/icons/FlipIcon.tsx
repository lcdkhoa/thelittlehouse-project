import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FlipIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4v16" />
      <path d="M9 8 6 12l3 4" />
      <path d="M15 8 18 12l-3 4" />
    </IconBase>
  );
}
