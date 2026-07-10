import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function NumberedListIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 6h10M10 12h10M10 18h10" />
      <path d="M4 4.6 5.3 4v4.2" />
      <path d="M3.6 11.2a1 1 0 0 1 1.8.6c0 1-1.9 1.5-1.9 2.6h2.1" />
      <path d="M3.6 17.1h1.8l-1.1 1.2a1 1 0 1 1-.6 1.6" />
    </IconBase>
  );
}
