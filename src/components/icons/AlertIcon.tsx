import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function AlertIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4 2.5 20h19L12 4Z" />
      <path d="M12 10v4" />
      <circle cx="12" cy="17.4" r=".6" fill="currentColor" />
    </IconBase>
  );
}
