import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SendIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20.5 3.5 3.6 10.35a.75.75 0 0 0 .05 1.4l5.6 1.99 1.99 5.6a.75.75 0 0 0 1.4.05L20.5 3.5Z" />
      <path d="M10.25 13.75 20.5 3.5" />
    </IconBase>
  );
}
