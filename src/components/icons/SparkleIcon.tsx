import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SparkleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M12 3.5 13.94 10.06 20.5 12 13.94 13.94 12 20.5 10.06 13.94 3.5 12 10.06 10.06Z"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
