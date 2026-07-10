import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MegaphoneIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 10a1 1 0 0 1 1-1h3l9-5v16l-9-5v3a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2v-6Z" />
      <path d="M20 9.5a3.5 3.5 0 0 1 0 5" />
    </IconBase>
  );
}
