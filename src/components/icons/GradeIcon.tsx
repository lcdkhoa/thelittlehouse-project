import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GradeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L2.6 9.6l5.8-.8Z" />
    </IconBase>
  );
}
