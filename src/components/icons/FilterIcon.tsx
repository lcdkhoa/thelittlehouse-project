import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FilterIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 7h2M12 7h8" />
      <path d="M4 12h8M18 12h2" />
      <path d="M4 17h2M12 17h8" />
      <circle cx="9" cy="7" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="9" cy="17" r="2" />
    </IconBase>
  );
}
