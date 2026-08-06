import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FolderIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h3.4a2 2 0 0 1 1.5.7l1.35 1.55a1 1 0 0 0 .75.35h6.5a2 2 0 0 1 2 2v8.4a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V6.5Z" />
    </IconBase>
  );
}
