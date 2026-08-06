import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BookIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3.5h13a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6A2 2 0 0 1 4 18.5v-13A2 2 0 0 1 6 3.5Z" />
      <path d="M8.5 3.5v17" />
    </IconBase>
  );
}
