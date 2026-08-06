import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ClipboardCheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 4.5H7A2.5 2.5 0 0 0 4.5 7v11.5A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V7A2.5 2.5 0 0 0 17 4.5h-2" />
      <path d="M9.75 3h4.5A1.75 1.75 0 0 1 16 4.75v.5A1.75 1.75 0 0 1 14.25 7h-4.5A1.75 1.75 0 0 1 8 5.25v-.5A1.75 1.75 0 0 1 9.75 3Z" />
      <path data-draw pathLength="24" d="M8.5 13.5 10.5 16 15.5 11" />
    </IconBase>
  );
}
