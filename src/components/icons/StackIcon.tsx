import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function StackIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.5 20.5 8 12 12.5 3.5 8 12 3.5Z" />
      <path d="M3.5 12 12 16.5l8.5-4.5" />
      <path d="M3.5 16 12 20.5l8.5-4.5" />
    </IconBase>
  );
}
