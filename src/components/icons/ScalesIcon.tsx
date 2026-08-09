import IconBase from "./IconBase";
import type { IconProps } from "./types";

// Không có chấm trên đỉnh cột: ở 16px nó dính vào đòn cân thành một vệt dày,
// và bỏ đi thì cột đọc rõ hơn ở mọi cỡ (đã dựng ra so hai bản).
export default function ScalesIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4.5v15.5" />
      <path d="M8 20h8" />
      <path d="M5.5 8h13" />
      <path d="M5.5 8 2.5 14.5h6Z" />
      <path d="M18.5 8l-3 6.5h6Z" />
    </IconBase>
  );
}
