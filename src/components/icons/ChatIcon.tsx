import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChatIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 12a7.5 7.5 0 0 1-10.8 6.7L4 20l1.3-4A7.5 7.5 0 1 1 20 12Z" />
    </IconBase>
  );
}
