import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HeadphonesIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      {/* Headband + two ear cups — the audio-lesson glyph (D-192). */}
      <path data-draw d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <path d="M4 14a2 2 0 0 1 2-2h1v6H6a2 2 0 0 1-2-2v-2Z" fill="currentColor" stroke="none" />
      <path d="M20 14a2 2 0 0 0-2-2h-1v6h1a2 2 0 0 0 2-2v-2Z" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
