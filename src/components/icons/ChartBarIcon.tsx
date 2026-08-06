import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChartBarIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 4v14.5a1.5 1.5 0 0 0 1.5 1.5H20" />
      <path d="M8.5 20v-4.5M13 20v-9M17.5 20v-6" />
    </IconBase>
  );
}
