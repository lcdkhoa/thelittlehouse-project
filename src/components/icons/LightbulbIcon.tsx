import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function LightbulbIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.25a6.25 6.25 0 0 1 4.15 10.9c-.72.65-1.15 1.35-1.15 2.35H9c0-1-.43-1.7-1.15-2.35A6.25 6.25 0 0 1 12 3.25Z" />
      <path d="M9.5 19h5M10.75 21.5h2.5" />
    </IconBase>
  );
}
