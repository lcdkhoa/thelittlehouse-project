import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TrophyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 4h12v5a6 6 0 0 1-12 0V4Z" />
      <path d="M6 6a3.5 3.5 0 0 0 0 6" />
      <path d="M18 6a3.5 3.5 0 0 1 0 6" />
      <path d="M12 15v2.5" />
      <path d="M9 18.5h6" />
      <path d="M7.5 21h9" />
    </IconBase>
  );
}
