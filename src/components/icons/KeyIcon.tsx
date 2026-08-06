import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function KeyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="8.75" cy="8.75" r="4.25" />
      <path d="m11.75 11.75 8 8" />
      <path d="M15.25 15.25 17.5 13M18 18l2-2" />
    </IconBase>
  );
}
