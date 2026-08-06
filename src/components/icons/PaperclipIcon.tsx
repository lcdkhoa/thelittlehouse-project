import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PaperclipIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19.5 11.75 11 20.25a5.25 5.25 0 0 1-7.4-7.4l8.65-8.65a3.55 3.55 0 0 1 4.95 4.95l-8.65 8.65a1.75 1.75 0 0 1-2.45-2.45l7.65-7.65" />
    </IconBase>
  );
}
