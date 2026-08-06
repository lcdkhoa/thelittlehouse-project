import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TrueFalseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      {/* A tick and a cross — the two answers, not an on/off switch. */}
      <path d="M3 8.75 6.25 12 12 5.75" />
      <path d="M13.5 12.5 20.5 19.5M20.5 12.5l-7 7" />
    </IconBase>
  );
}
