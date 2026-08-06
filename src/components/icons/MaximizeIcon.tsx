import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MaximizeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 3.5H5.5a2 2 0 0 0-2 2V9M15 3.5h3.5a2 2 0 0 1 2 2V9M20.5 15v3.5a2 2 0 0 1-2 2H15M9 20.5H5.5a2 2 0 0 1-2-2V15" />
    </IconBase>
  );
}
