import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ColorResetIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 5.5 7.5 14a5 5 0 1 0 9 0Z" />
      <path d="M7 17 17 7" />
    </IconBase>
  );
}
