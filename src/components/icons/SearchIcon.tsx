import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SearchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4-4" />
    </IconBase>
  );
}
