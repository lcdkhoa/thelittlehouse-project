import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PublishIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      {/* A rocket, not a tray: the button that uses this already carries its own
       arrow, and `publish` means taking a draft course public. */}
      <path d="M12 2.5c2.75 2.6 4.25 6 4.25 9.9 0 2-.4 3.9-1.15 5.6h-6.2A14.4 14.4 0 0 1 7.75 12.4c0-3.9 1.5-7.3 4.25-9.9Z" />
      <path d="M8.55 17.05 6 19V14l1.9-1.5M15.45 17.05 18 19v-5l-1.9-1.5" />
      <circle cx="12" cy="10.25" r="2" />
    </IconBase>
  );
}
