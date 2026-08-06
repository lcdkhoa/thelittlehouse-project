import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MedalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M8.5 3 11 8.75M15.5 3 13 8.75" />
      <circle cx="12" cy="14.4" r="6" />
      <path
        d="M12 10.8 12.97 13.07 15.42 13.29 13.57 14.91 14.12 17.31 12 16.05 9.88 17.31 10.43 14.91 8.58 13.29 11.03 13.07Z"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
