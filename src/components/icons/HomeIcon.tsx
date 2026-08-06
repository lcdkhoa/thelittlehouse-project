import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HomeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 10.75 10.85 4.6a1.8 1.8 0 0 1 2.3 0l7.35 6.15" />
      <path d="M5.5 9.3V19a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V9.3" />
      <path d="M9.75 21v-5.25A1.25 1.25 0 0 1 11 14.5h2a1.25 1.25 0 0 1 1.25 1.25V21" />
    </IconBase>
  );
}
