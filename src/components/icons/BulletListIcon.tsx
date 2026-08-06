import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BulletListIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle data-dot cx="4.5" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle data-dot cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle data-dot cx="4.5" cy="18" r="1.2" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
