import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChartBarIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 19V5M4 19h16M8 19v-6M12 19V8M16 19v-9M20 19v-4" />
    </IconBase>
  );
}
