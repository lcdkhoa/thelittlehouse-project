import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ClipboardCheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" />
      <path d="M9 3.5h6a1 1 0 0 1 1 1V6a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" />
      <path data-draw d="m9 14 2 2 4-4" />
    </IconBase>
  );
}
