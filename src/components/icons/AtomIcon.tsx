import IconBase from "./IconBase";
import type { IconProps } from "./types";

// HAI quỹ đạo, không phải ba. Ba ellipse là hình vẽ sách giáo khoa nhưng ở
// 16-18px (cỡ chip lọc môn) nó bết thành một cục đen không đọc được — đã dựng
// ra xem cạnh nhau ở 16/18/24/96px rồi mới chốt. Biến thể hai ellipse vuông góc
// (90°) thì đối xứng nên hoá ra bông hoa bốn cánh; 60° giữ được dáng nghiêng.
export default function AtomIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle data-dot cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <ellipse cx="12" cy="12" rx="9" ry="3.6" />
      <ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)" />
    </IconBase>
  );
}
