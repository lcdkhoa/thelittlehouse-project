import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TrashIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 7h16" />
      <path d="M9.5 7V5.25A1.75 1.75 0 0 1 11.25 3.5h1.5A1.75 1.75 0 0 1 14.5 5.25V7" />
      <path d="M5.75 7 6.6 19.15A2.5 2.5 0 0 0 9.1 21.5h5.8a2.5 2.5 0 0 0 2.5-2.35L18.25 7" />
      <path d="M10.25 11.25v6M13.75 11.25v6" />
    </IconBase>
  );
}
