import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GlobeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.45 2.5 2.45 15.5 0 18M12 3c-2.45 2.5-2.45 15.5 0 18" />
    </IconBase>
  );
}
