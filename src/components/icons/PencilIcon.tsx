import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PencilIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15.5 5.5 18.5 8.5M4 20l1-4L16 5a2 2 0 0 1 3 3L8 19l-4 1Z" />
    </IconBase>
  );
}
