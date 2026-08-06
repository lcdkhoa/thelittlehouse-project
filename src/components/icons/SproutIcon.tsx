import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SproutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 20.5v-6.5" />
      <path d="M12 14c0-3.3 2.6-5.5 6.5-5.5 0 3.3-2.6 5.5-6.5 5.5Z" />
      <path d="M12 16.75c0-3.3-2.6-5.5-6.5-5.5 0 3.3 2.6 5.5 6.5 5.5Z" />
    </IconBase>
  );
}
