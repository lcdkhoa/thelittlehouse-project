import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BoldIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M7 5v14M7 5h6a3.5 3.5 0 0 1 0 7H7m0 0h7a3.5 3.5 0 0 1 0 7H7" />
    </IconBase>
  );
}
