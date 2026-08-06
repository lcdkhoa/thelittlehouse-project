import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MegaphoneIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 10.75 19.5 6v12L4 13.25v-2.5Z" />
      <path d="M11.5 15.55a3.1 3.1 0 1 1-4.5-1.4" />
      <path d="M21 10.25a2.75 2.75 0 0 1 0 3.5" />
    </IconBase>
  );
}
