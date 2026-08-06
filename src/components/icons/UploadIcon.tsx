import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UploadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 15.5V4M8 8l4-4 4 4" />
      <path d="M4 16.5v2A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-2" />
    </IconBase>
  );
}
