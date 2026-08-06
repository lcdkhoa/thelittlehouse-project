import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TagIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12.5 3.5H6a2 2 0 0 0-2 2v6.5a2 2 0 0 0 .6 1.4l9 9a2 2 0 0 0 2.8 0l6-6a2 2 0 0 0 0-2.8l-9-9a2 2 0 0 0-1.4-.6Z" />
      <circle data-dot cx="8" cy="8" r="1.35" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
