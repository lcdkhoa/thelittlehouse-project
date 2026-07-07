import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HourglassIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9M17 3c0 5-5 6-5 9M7 21c0-5 5-6 5-9M17 21c0-5-5-6-5-9" />
    </IconBase>
  );
}
