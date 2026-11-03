"use client";

// ─── Dải "Hợp với lớp nào?" (D-388) ──────────────────────────────────────────
// Chỉ làn giáo viên dựng dải này: nó trả lời "cái này có hợp với tôi không", mà
// câu hỏi đó chỉ người cân nhắc MỞ LỚP mới hỏi.
//
// Bốn ô bám vào năng lực CÓ THẬT (nhiều lớp trên một khoá, khoá chương theo
// lịch, xuất CSV, giáo viên phụ, ngân hàng câu hỏi, buổi học trực tiếp, chứng
// chỉ QR). Cố ý KHÔNG có ô "trường học" / "doanh nghiệp" — sản phẩm không có
// khái niệm tổ chức. Dòng cuối dải nói thẳng một số công cụ thuộc gói trả phí,
// nếu không thì bốn ô đang quảng cáo tính năng trả phí như thể miễn phí.
import { Box, Typography } from "@mui/material";
import type { ComponentType } from "react";
import {
  GraduationCapIcon,
  MedalIcon,
  UserPlusIcon,
  UsersIcon,
  type IconProps,
} from "@/components/icons";
import { LANE_COLOR, type LandingFit, type LandingLane } from "./content";

const ICON: Record<LandingFit["icon"], ComponentType<IconProps>> = {
  teacher: UserPlusIcon,
  school: GraduationCapIcon,
  group: UsersIcon,
  certificate: MedalIcon,
};

export default function AudienceFits({
  lane,
  fits,
  note,
}: {
  lane: LandingLane;
  fits: LandingFit[];
  note: string;
}) {
  const accent = LANE_COLOR[lane];

  return (
    <Box>
      <Box
        sx={{
          display: "grid",
          gap: 3,
          mt: 3,
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            sm: "repeat(2, minmax(0, 1fr))",
            lg: "repeat(4, minmax(0, 1fr))",
          },
        }}
      >
        {fits.map((fit) => {
          const Icon = ICON[fit.icon];
          return (
            <Box
              key={fit.title}
              component="article"
              sx={{
                display: "flex",
                flexDirection: "column",
                minWidth: 0,
                p: 3,
                borderRadius: 1,
                border: "1px solid",
                borderColor: "divider",
                bgcolor: "background.paper",
              }}
            >
              <Box
                sx={{
                  width: 42,
                  height: 42,
                  borderRadius: "var(--lh-radius-sm)",
                  display: "grid",
                  placeItems: "center",
                  mb: 2,
                  color: `${accent}.main`,
                  bgcolor: `${accent}.50`,
                  transition: "background-color 0.4s ease, color 0.4s ease",
                }}
              >
                <Icon size={22} />
              </Box>

              {/* Tiêu đề chừa sẵn hai dòng: bốn thẻ cạnh nhau, tiêu đề dài ngắn
                  khác nhau thì gạch đầu dòng bên dưới lệch hẳn một dòng. */}
              <Typography
                variant="h5"
                sx={{ fontSize: "1.02rem", lineHeight: 1.3, minHeight: { sm: "2.6em" } }}
              >
                {fit.title}
              </Typography>

              <Box
                component="ul"
                sx={{ listStyle: "none", m: 0, mt: 1.5, p: 0, display: "grid", gap: 1.25 }}
              >
                {fit.points.map((point) => (
                  <Box
                    component="li"
                    key={point}
                    sx={{ position: "relative", pl: 2, color: "text.secondary" }}
                  >
                    <Box
                      aria-hidden
                      sx={{
                        position: "absolute",
                        left: 0,
                        top: "0.65em",
                        width: 7,
                        height: "1px",
                        bgcolor: `${accent}.200`,
                        transition: "background-color 0.4s ease",
                      }}
                    />
                    <Typography variant="body2">{point}</Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          );
        })}
      </Box>

      <Typography variant="body2" sx={{ mt: 3, color: "text.disabled" }}>
        {note}
      </Typography>
    </Box>
  );
}
