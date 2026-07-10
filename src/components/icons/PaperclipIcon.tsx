import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PaperclipIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 11.5 11.5 20a5 5 0 0 1-7-7l8.5-8.5a3.2 3.2 0 0 1 4.6 4.6l-8.6 8.5a1.5 1.5 0 0 1-2.1-2.1l7.8-7.8" />
    </IconBase>
  );
}
