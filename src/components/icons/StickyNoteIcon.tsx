import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function StickyNoteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 6.5A2 2 0 0 1 6.5 4.5h11a2 2 0 0 1 2 2V13L13 19.5H6.5a2 2 0 0 1-2-2V6.5Z" />
      <path d="M19.5 13H15a2 2 0 0 0-2 2v4.5" />
    </IconBase>
  );
}
