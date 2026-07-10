import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Hollow circle — a lesson that is not yet complete (pairs with CheckCircleIcon; S2, D-170). */
export default function CircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
    </IconBase>
  );
}
