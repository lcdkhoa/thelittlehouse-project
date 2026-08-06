import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PencilIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15 5.5 18.5 9" />
      <path d="M4.5 19.5l.9-3.55a2 2 0 0 1 .53-.95L16.6 4.35a2.35 2.35 0 0 1 3.18 3.18L9.07 18.04a2 2 0 0 1-.96.53l-3.61.93Z" />
    </IconBase>
  );
}
