import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CreditCardIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </IconBase>
  );
}
