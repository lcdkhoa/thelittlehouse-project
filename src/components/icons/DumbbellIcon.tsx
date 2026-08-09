import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function DumbbellIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 9v6" />
      <path d="M8 6.5v11" />
      <path d="M16 6.5v11" />
      <path d="M19 9v6" />
      <path d="M8 12h8" />
    </IconBase>
  );
}
