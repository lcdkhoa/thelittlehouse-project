import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PaletteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-1 2-2s.6-2 2-2h1.5A3.5 3.5 0 0 0 21 13.5 8.5 8.5 0 0 0 12 3Z" />
      <circle cx="7.5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="9.5" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="14" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
