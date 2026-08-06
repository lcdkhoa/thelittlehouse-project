import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function DownloadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4v11.5M8 11.5l4 4 4-4" />
      <path d="M4 16.5v2A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-2" />
    </IconBase>
  );
}
