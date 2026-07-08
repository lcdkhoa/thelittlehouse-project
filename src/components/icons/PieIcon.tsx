import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PieIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 12V3.5M12 12l7.5 4" />
    </IconBase>
  );
}
