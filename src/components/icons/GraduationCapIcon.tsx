import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GraduationCapIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4 21 8l-9 4-9-4 9-4Z" />
      <path d="M6.5 9.5V13c0 1.6 2.45 2.75 5.5 2.75s5.5-1.15 5.5-2.75V9.5" />
      <path d="M19 9.25V13" />
      <circle data-dot cx="19" cy="14.75" r="1.2" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
