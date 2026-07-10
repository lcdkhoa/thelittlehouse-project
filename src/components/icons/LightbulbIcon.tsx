import IconBase from "./IconBase";
import type { IconProps } from "./types";

/** Lightbulb — the "tip" callout marker (S2, D-170). */
export default function LightbulbIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 0 1 4 10.5c-.7.6-1 1.2-1 2H9c0-.8-.3-1.4-1-2A6 6 0 0 1 12 3Z" />
    </IconBase>
  );
}
