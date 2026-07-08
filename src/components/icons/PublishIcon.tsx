import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PublishIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3v12M8 7l4-4 4 4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
    </IconBase>
  );
}
