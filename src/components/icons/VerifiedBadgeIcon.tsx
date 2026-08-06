import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function VerifiedBadgeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.5 5.5 6V12C5.5 16.5 8 19.5 12 20.5 16 19.5 18.5 16.5 18.5 12V6Z" />
      <path data-draw pathLength="24" d="M7.5 12.5 10.5 15 16.5 9" />
    </IconBase>
  );
}
