import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function QuoteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M4 15.5c0-3.5 1.6-6.1 4.6-7.5l.9 1.9c-1.6.85-2.6 2-2.9 3.35h1.9V17H4v-1.5Z"
        fill="currentColor"
        stroke="none"
      />
      <path
        d="M13.5 15.5c0-3.5 1.6-6.1 4.6-7.5l.9 1.9c-1.6.85-2.6 2-2.9 3.35H18V17h-4.5v-1.5Z"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
