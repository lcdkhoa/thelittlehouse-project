import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PlusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 5v14M5 12h14" />
    </IconBase>
  );
}
