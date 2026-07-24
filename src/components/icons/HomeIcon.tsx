import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Home — the "back to course" affordance in the player rail (D-244). */
export default function HomeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 11 12 4l8 7" />
      <path d="M6 9.5V20h12V9.5" />
      <path d="M10 20v-5.5h4V20" />
    </IconBase>
  );
}
