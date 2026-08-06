import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ItalicIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 5.5h8.5M5.5 18.5H14M14.75 5.5 9.25 18.5" />
    </IconBase>
  );
}
