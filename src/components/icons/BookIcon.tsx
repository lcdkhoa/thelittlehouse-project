import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BookIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3h11a2 2 0 0 1 2 2v15a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M6 19a2 2 0 0 0-2 2" />
    </IconBase>
  );
}
