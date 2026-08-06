import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FileIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13.5 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8.5l-5-5Z" />
      <path d="M13.5 3.5V6.5a2 2 0 0 0 2 2h3" />
    </IconBase>
  );
}
