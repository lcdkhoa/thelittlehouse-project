import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TrendingUpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 17 9.5 12 13 14.5 20 7" />
      <path d="M14.5 7H20v5.5" />
    </IconBase>
  );
}
