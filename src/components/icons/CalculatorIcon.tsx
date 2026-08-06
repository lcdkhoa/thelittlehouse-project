import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CalculatorIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4.5" y="2.5" width="15" height="19" rx="3.5" />
      <rect x="7.5" y="5.5" width="9" height="3.5" rx="1.25" />
      <circle data-dot cx="9" cy="13" r="1.05" fill="currentColor" stroke="none" />
      <circle data-dot cx="12" cy="13" r="1.05" fill="currentColor" stroke="none" />
      <circle data-dot cx="15" cy="13" r="1.05" fill="currentColor" stroke="none" />
      <circle data-dot cx="9" cy="17.25" r="1.05" fill="currentColor" stroke="none" />
      <circle data-dot cx="12" cy="17.25" r="1.05" fill="currentColor" stroke="none" />
      <circle data-dot cx="15" cy="17.25" r="1.05" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
