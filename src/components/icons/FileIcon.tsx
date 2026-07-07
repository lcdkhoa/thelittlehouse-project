import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FileIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9l-6-6Z" />
      <path d="M13 3v6h6" />
    </IconBase>
  );
}
