import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UndoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M8.5 7.5 4.5 11.5l4 4" />
      <path d="M4.5 11.5H14a5.5 5.5 0 0 1 5.5 5.5v1.5" />
    </IconBase>
  );
}
