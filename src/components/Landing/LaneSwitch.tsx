"use client";

// ─── Công tắc hai cửa trên landing (D-387) ───────────────────────────────────
// Landing giữ MỘT sản phẩm và cho khách chọn phía để nhìn. Công tắc này đổi làn;
// phần đổi màu + đổi nội dung nằm ở các component đọc `lane`, không nằm ở đây.
//
// Dùng `ToggleButtonGroup` của MUI thay vì tự vẽ hai nút: đó đã là cách repo làm
// segmented control (`src/app/pricing/PricingTable.tsx` cho kỳ thanh toán), và
// nó tự đặt `aria-pressed` + điều hướng bàn phím — thứ hai cái <button> rời sẽ
// phải viết tay.
import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import { tokens } from "@/styles/color";
import { LANE_COLOR, LANES, type LandingLane, type LandingStrings } from "./content";

export default function LaneSwitch({
  lane,
  onChange,
  copy,
}: {
  lane: LandingLane;
  onChange: (lane: LandingLane) => void;
  copy: LandingStrings;
}) {
  return (
    <ToggleButtonGroup
      exclusive
      value={lane}
      aria-label={copy.shared.doorsLabel}
      // Bấm lại đúng làn đang mở ⇒ MUI gửi `null`. Bỏ qua, đừng để trang rơi vào
      // trạng thái không có làn nào — trang luôn phải nói với MỘT ai đó.
      onChange={(_, next: LandingLane | null) => {
        if (next) onChange(next);
      }}
      sx={{
        bgcolor: "background.body",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: `${tokens.radius.pill}px`,
        p: 0.375,
        gap: 0.25,
      }}
    >
      {LANES.map((value) => (
        <ToggleButton
          key={value}
          value={value}
          disableRipple
          sx={{
            border: 0,
            borderRadius: `${tokens.radius.pill}px !important`,
            px: 2,
            py: 0.875,
            fontSize: "0.86rem",
            fontWeight: 600,
            textTransform: "none",
            color: "text.secondary",
            whiteSpace: "nowrap",
            transition: "background-color 0.28s ease, color 0.28s ease",
            "&.Mui-selected": {
              bgcolor: `${LANE_COLOR[value]}.main`,
              color: `${LANE_COLOR[value]}.contrastText`,
              "&:hover": { bgcolor: `${LANE_COLOR[value]}.dark` },
            },
            "@media (prefers-reduced-motion: reduce)": { transition: "none" },
          }}
        >
          {copy[value].door}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
