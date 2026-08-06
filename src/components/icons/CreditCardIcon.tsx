import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CreditCardIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="2.5" y="5" width="19" height="14" rx="3.5" />
      <path d="M2.5 10h19" />
      <path d="M6.5 14.5h4" />
    </IconBase>
  );
}
