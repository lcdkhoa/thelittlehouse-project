import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CrownIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 18.5h16" />
      <path d="M4.5 18.5 3.25 8.9a.75.75 0 0 1 1.2-.68l4.05 3.13 2.85-5.6a.75.75 0 0 1 1.3 0l2.85 5.6 4.05-3.13a.75.75 0 0 1 1.2.68L19.5 18.5" />
    </IconBase>
  );
}
