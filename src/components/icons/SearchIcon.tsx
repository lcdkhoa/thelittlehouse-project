import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SearchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.25 15.25 4.75 4.75" />
    </IconBase>
  );
}
