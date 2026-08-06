import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SubscriptIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 9 11 15M11 9 5 15" />
      <path d="M14 16a1.2 1.2 0 0 1 2.06.825c0 .86-2.06 1.425-2.06 2.44h2.18" />
    </IconBase>
  );
}
