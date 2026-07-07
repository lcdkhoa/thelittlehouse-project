import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function StackIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.5 21 8l-9 4.5L3 8l9-4.5Z" />
      <path d="m3 13 9 4.5L21 13" />
    </IconBase>
  );
}
