import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PieIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 16.1A9 9 0 1 1 9.2 3.5" />
      <path d="M21 12A9 9 0 0 0 12 3v9Z" />
    </IconBase>
  );
}
