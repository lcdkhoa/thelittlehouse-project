import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChevronDoubleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m6 5 6 6 6-6" />
      <path d="m6 13 6 6 6-6" />
    </IconBase>
  );
}
