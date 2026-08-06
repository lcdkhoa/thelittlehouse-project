import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChatIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20.5 11.75a8.5 8.5 0 0 1-11.85 7.45l-4.2 1.28a.85.85 0 0 1-1.06-1.06l1.28-4.2A8.5 8.5 0 1 1 20.5 11.75Z" />
    </IconBase>
  );
}
