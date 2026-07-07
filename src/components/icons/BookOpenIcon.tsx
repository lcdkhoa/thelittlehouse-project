import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BookOpenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 6.5C10.5 5.5 8 5 4 5v13c4 0 6.5.5 8 1.5 1.5-1 4-1.5 8-1.5V5c-4 0-6.5.5-8 1.5Z" />
      <path d="M12 6.5v13" />
    </IconBase>
  );
}
