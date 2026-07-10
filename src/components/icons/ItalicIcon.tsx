import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ItalicIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 5h8M6 19h8M14 5l-4 14" />
    </IconBase>
  );
}
