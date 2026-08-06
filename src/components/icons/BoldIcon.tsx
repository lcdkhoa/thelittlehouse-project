import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BoldIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M7 5.5h5.75a3.75 3.75 0 0 1 0 7.5h1a3.75 3.75 0 0 1 0 7.5H7V5.5Z" />
    </IconBase>
  );
}
