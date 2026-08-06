import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TableIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="4" width="16" height="16" rx="3.5" />
      <path d="M4 12h16M12 4v16" />
    </IconBase>
  );
}
