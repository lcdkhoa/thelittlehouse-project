import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MedalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="14" r="5" />
      <path d="m8.5 9.5-3-6M15.5 9.5l3-6M12 14v0" />
      <path
        d="m12 12.4 1 2 2 .2-1.5 1.4.4 2-1.9-1-1.9 1 .4-2L9 14.6l2-.2 1-2Z"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
