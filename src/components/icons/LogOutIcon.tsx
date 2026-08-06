import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function LogOutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.5 21H6A2.5 2.5 0 0 1 3.5 18.5v-13A2.5 2.5 0 0 1 6 3h3.5" />
      <path d="m16 16.5 4.5-4.5L16 7.5M20.5 12H9.5" />
    </IconBase>
  );
}
