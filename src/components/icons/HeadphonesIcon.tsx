import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HeadphonesIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      {/* Headband + two ear cups — the audio-lesson glyph (D-192). */}
      <path data-draw pathLength="24" d="M5.25 13V11a6.75 6.75 0 0 1 13.5 0v2" />
      <rect x="3" y="12.5" width="4.5" height="8" rx="2.25" />
      <rect x="16.5" y="12.5" width="4.5" height="8" rx="2.25" />
    </IconBase>
  );
}
