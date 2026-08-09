import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MusicIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.5 17.5V5l10-1.8v12" />
      <circle cx="7" cy="17.5" r="2.5" />
      <circle cx="17" cy="15.2" r="2.5" />
    </IconBase>
  );
}
