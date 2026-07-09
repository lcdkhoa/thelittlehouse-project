import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function DownloadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 15V3M8 11l4 4 4-4" />
      <path d="M4 17v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </IconBase>
  );
}
