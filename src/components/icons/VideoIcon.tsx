import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function VideoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="6" width="12" height="12" rx="2" />
      <path d="m15 10 6-3v10l-6-3v-4Z" />
    </IconBase>
  );
}
