import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function StickyNoteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 4h14v9l-6 6H5Z" />
      <path d="M13 19v-6h6" />
    </IconBase>
  );
}
