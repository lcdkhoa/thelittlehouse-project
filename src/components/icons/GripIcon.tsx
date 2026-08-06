import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GripIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle data-dot cx="9" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle data-dot cx="15" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle data-dot cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle data-dot cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle data-dot cx="9" cy="18" r="1.2" fill="currentColor" stroke="none" />
      <circle data-dot cx="15" cy="18" r="1.2" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
