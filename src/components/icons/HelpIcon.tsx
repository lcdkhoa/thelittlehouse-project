import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HelpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4" />
      <circle cx="12" cy="17.5" r=".6" fill="currentColor" />
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
    </IconBase>
  );
}
