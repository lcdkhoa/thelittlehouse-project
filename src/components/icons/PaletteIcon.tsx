import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PaletteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3a9 9 0 1 0 0 18c1.35 0 1.95-.9 1.95-1.95s.65-2.1 2.1-2.1h1.7A5.25 5.25 0 0 0 21 11.7A9 9 0 0 0 12 3Z" />
      <circle data-dot cx="7.5" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle data-dot cx="9.75" cy="8.25" r="1.15" fill="currentColor" stroke="none" />
      <circle data-dot cx="14.25" cy="8" r="1.15" fill="currentColor" stroke="none" />
      <circle data-dot cx="16.75" cy="11.25" r="1.15" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
