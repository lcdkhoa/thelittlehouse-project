import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HeartIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 20s-7-4.4-9.3-8.6C1 8 2.8 4.5 6.2 4.5c2 0 3.2 1.1 3.8 2 .6-.9 1.8-2 3.8-2 3.4 0 5.2 3.5 3.5 6.9C19 15.6 12 20 12 20Z" />
    </IconBase>
  );
}
