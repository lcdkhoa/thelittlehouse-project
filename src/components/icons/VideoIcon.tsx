import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function VideoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="6" width="12.5" height="12" rx="3.5" />
      <path d="M15.5 13.5 20.5 16.25V7.75L15.5 10.5" />
    </IconBase>
  );
}
