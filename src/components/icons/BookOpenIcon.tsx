import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BookOpenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 6.75C10.3 5.6 7.7 5 4.5 5A.5.5 0 0 0 4 5.5v12a.5.5 0 0 0 .5.5c3.2 0 5.8.6 7.5 1.75 1.7-1.15 4.3-1.75 7.5-1.75a.5.5 0 0 0 .5-.5v-12a.5.5 0 0 0-.5-.5c-3.2 0-5.8.6-7.5 1.75Z" />
      <path d="M12 6.75v13" />
    </IconBase>
  );
}
