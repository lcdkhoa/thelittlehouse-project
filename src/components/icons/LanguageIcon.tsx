import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function LanguageIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 6h8" />
      <path d="M7 6v11" />
      <path d="M13.5 20 17 10.5 20.5 20" />
      <path d="M14.8 16.5h4.4" />
    </IconBase>
  );
}
