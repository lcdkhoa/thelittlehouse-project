import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MonitorIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="2.5" y="4" width="19" height="13" rx="3" />
      <path d="M12 17v3.5M8 20.5h8" />
    </IconBase>
  );
}
