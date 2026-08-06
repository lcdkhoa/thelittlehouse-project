import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function AlertIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10.3 4.15 2.62 17.6A2 2 0 0 0 4.35 20.6h15.3a2 2 0 0 0 1.73-3L13.7 4.15a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4.25" />
      <circle data-dot cx="12" cy="17.05" r="1.15" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
