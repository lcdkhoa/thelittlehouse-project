import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UndoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" />
    </IconBase>
  );
}
