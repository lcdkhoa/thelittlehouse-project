import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ExternalLinkIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14 4.5h5.5V10" />
      <path d="M19.5 4.5 12 12" />
      <path d="M18 13.5V18a2.5 2.5 0 0 1-2.5 2.5H6.5A2.5 2.5 0 0 1 4 18V8.5A2.5 2.5 0 0 1 6.5 6H11" />
    </IconBase>
  );
}
