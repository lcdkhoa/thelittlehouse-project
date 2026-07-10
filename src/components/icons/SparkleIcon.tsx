import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SparkleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
