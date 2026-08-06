import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function RedoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15.5 7.5 19.5 11.5l-4 4" />
      <path d="M19.5 11.5H10a5.5 5.5 0 0 0-5.5 5.5v1.5" />
    </IconBase>
  );
}
