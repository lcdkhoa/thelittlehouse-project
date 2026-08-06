import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HeartIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 19.6 4.9 12.5a5.05 5.05 0 0 1 7.1-7.1 5.05 5.05 0 0 1 7.1 7.1L12 19.6Z" />
    </IconBase>
  );
}
