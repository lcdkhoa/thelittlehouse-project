import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FlameIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3c1 3 4 4.5 4 8a4 4 0 0 1-8 0c0-1 .3-1.8.8-2.5C9 10 10 8 12 3Z" />
    </IconBase>
  );
}
