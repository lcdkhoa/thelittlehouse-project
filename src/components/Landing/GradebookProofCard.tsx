"use client";

// ─── Thẻ bằng chứng phía giáo viên trên hero (D-387) ─────────────────────────
// Đối xứng với `HeroChapterRail`: học sinh thấy chương đang học, thầy cô thấy
// sổ điểm đang chấm. Hai thẻ cùng khung, cùng bo góc, chỉ khác nội dung.
//
// ⚠ Vì sao thẻ này dùng dữ liệu MINH HOẠ trong khi `HeroChapterRail` dùng dữ
// liệu THẬT: rãnh chương lấy từ một khoá **công khai**, ai cũng xem được. Một sổ
// điểm thì không — nó chứa tên học sinh và điểm của họ. Đưa roster thật lên trang
// công khai cho khách chưa đăng nhập là rò rỉ dữ liệu cá nhân, không phải là
// marketing. Nên ba dòng dưới đây cố ý là tên bịa, và KHÔNG có đường nào để
// chúng bị thay bằng dữ liệu thật.
import { Box, Paper, Typography } from "@mui/material";
import ModernChip, { type ChipTone } from "@/components/ModernChip";
import { tokens } from "@/styles/color";
import type { LandingStrings } from "./content";

/** Ba trạng thái một bài nộp có thể ở: đã chấm · chờ chấm · chưa nộp. */
const ROWS: { initials: string; name: string; state: "graded" | "waiting" | "missing" }[] = [
  { initials: "HÀ", name: "Nguyễn Minh Hà", state: "graded" },
  { initials: "LO", name: "Trần Đức Long", state: "waiting" },
  { initials: "VY", name: "Phạm Bảo Vy", state: "missing" },
];

const TONE: Record<(typeof ROWS)[number]["state"], ChipTone> = {
  graded: "success",
  waiting: "warning",
  missing: "neutral",
};

export default function GradebookProofCard({
  copy,
  /** Số ghế của gói miễn phí — cùng nguồn với con số thứ ba dưới hero. */
  seatCap,
}: {
  copy: LandingStrings;
  seatCap: number;
}) {
  const { shared, teacher } = copy;
  const label: Record<(typeof ROWS)[number]["state"], string> = {
    graded: shared.gradebookGraded,
    waiting: shared.gradebookWaiting,
    missing: shared.gradebookMissing,
  };
  // Số ghế đang dùng chỉ là minh hoạ, nhưng TRẦN thì có thật (gói của người xem
  // sẽ thấy đúng con số này). Kẹp lại để không bao giờ in "12/6".
  const inUse = Math.max(0, Math.min(12, seatCap));

  return (
    <Paper
      elevation={0}
      sx={{
        width: "100%",
        maxWidth: 430,
        p: { xs: 2, sm: 2.5 },
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        bgcolor: "background.paper",
      }}
    >
      <Typography
        variant="caption"
        sx={{
          display: "block",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          color: "text.secondary",
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          fontWeight: 700,
        }}
      >
        {shared.gradebookClass}
      </Typography>

      <Box
        sx={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 1,
          mt: 0.5,
        }}
      >
        <Typography
          component="p"
          sx={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.05rem" }}
        >
          {shared.gradebookTitle}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
          {shared.gradebookDue}
        </Typography>
      </Box>

      <Box component="ul" sx={{ listStyle: "none", m: 0, mt: 1.5, p: 0 }}>
        {ROWS.map((row) => (
          <Box
            component="li"
            key={row.name}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.25,
              minWidth: 0,
              py: 1,
              borderTop: "1px solid",
              borderColor: "divider",
              "&:first-of-type": { borderTop: "none" },
            }}
          >
            <Box
              aria-hidden
              sx={{
                width: 28,
                height: 28,
                flexShrink: 0,
                borderRadius: `${tokens.radius.pill}px`,
                display: "grid",
                placeItems: "center",
                fontSize: "0.7rem",
                fontWeight: 700,
                bgcolor: "primary.50",
                color: "primary.dark",
              }}
            >
              {row.initials}
            </Box>
            <Typography
              variant="body2"
              sx={{
                flex: 1,
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {row.name}
            </Typography>
            <ModernChip size="small" tone={TONE[row.state]} label={label[row.state]} />
          </Box>
        ))}
      </Box>

      <Typography
        variant="caption"
        sx={{
          display: "block",
          mt: 1.75,
          pt: 1.5,
          borderTop: "1px solid",
          borderColor: "divider",
          color: "text.secondary",
        }}
      >
        {inUse}/{seatCap} {teacher.proofFoot}
      </Typography>
    </Paper>
  );
}
