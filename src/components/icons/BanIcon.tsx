import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BanIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M7 17 17 7" />
    </IconBase>
  );
}
