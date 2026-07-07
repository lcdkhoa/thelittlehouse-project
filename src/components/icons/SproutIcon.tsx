import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SproutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 20v-7" />
      <path d="M12 13c0-3 2.5-5 6-5 0 3-2.5 5-6 5Z" />
      <path d="M12 15c0-3-2.5-5-6-5 0 3 2.5 5 6 5Z" />
    </IconBase>
  );
}
