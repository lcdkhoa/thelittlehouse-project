import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function QuoteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 8H6a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v1a2 2 0 0 1-2 2" />
      <path d="M20 8h-3a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v1a2 2 0 0 1-2 2" />
    </IconBase>
  );
}
