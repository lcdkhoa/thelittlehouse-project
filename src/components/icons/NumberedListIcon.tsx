import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function NumberedListIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 6h10M10 12h10M10 18h10" />
      <path d="M3.75 4.55 5.5 3.5v5M4 8.5h3" />
      <path d="M3.6 10.9a1.6 1.6 0 0 1 2.75 1.1c0 1.15-2.75 1.9-2.75 3.25h2.9" />
      <path d="M3.7 16.15a1.5 1.5 0 0 1 2.6 1.05A1.35 1.35 0 0 1 4.95 18.6a1.4 1.4 0 0 1 1.4 1.4 1.5 1.5 0 0 1-2.65 1.05" />
    </IconBase>
  );
}
