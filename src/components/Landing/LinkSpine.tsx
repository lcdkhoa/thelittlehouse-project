"use client";

// ─── Dải "Một đường link, hai phía" (D-387) ──────────────────────────────────
// Phần được phép nổi nhất của landing, và là phần duy nhất. Nó vẽ đúng mô hình
// thật chứ không vẽ cho đẹp:
//   · ghi danh khoá CÔNG KHAI luôn miễn phí, rơi vào lớp OPEN "học tự do"
//     (`src/app/api/courses/[id]/enroll/route.ts`);
//   · ghế chỉ bị tiêu khi giáo viên nhận học viên vào lớp MANAGED.
// Phía không thuộc làn đang chọn MỜ đi nhưng vẫn đọc được — người xem luôn thấy
// phía bên kia, đó là cả ý của dải này.
import { Box, Paper, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { UserPlusIcon, UsersIcon } from "@/components/icons";
import LessonTypeIcon from "@/components/LessonTypeIcon";
import { useLocale } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HeroRailData } from "./HeroChapterRail";
import { LANE_COLOR, type LandingLane, type LandingStrings } from "./content";

/** Độ mờ của phía đối diện — vẫn đọc được, chỉ lùi lại một bước. */
const DIMMED = 0.62;

function Side({
  tag,
  title,
  body,
  lit,
  lane,
  children,
}: {
  tag: string;
  title: string;
  body: string;
  lit: boolean;
  lane: LandingLane;
  children?: ReactNode;
}) {
  return (
    <Paper
      elevation={0}
      sx={{
        p: 2.5,
        minWidth: 0,
        height: "100%",
        borderRadius: 1,
        border: "1px solid",
        borderColor: lit ? `${LANE_COLOR[lane]}.200` : "divider",
        bgcolor: "background.paper",
        opacity: lit ? 1 : DIMMED,
        boxShadow: lit ? 2 : 0,
        transition: "opacity 0.4s ease, border-color 0.4s ease, box-shadow 0.4s ease",
        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
      }}
    >
      <Typography
        variant="caption"
        sx={{
          display: "block",
          color: "text.secondary",
          textTransform: "uppercase",
          letterSpacing: "0.1em",
          fontWeight: 700,
        }}
      >
        {tag}
      </Typography>
      <Typography
        component="h3"
        sx={{
          mt: 1.25,
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: "1.02rem",
          letterSpacing: "-0.01em",
        }}
      >
        {title}
      </Typography>
      <Typography variant="body2" sx={{ mt: 1, color: "text.secondary" }}>
        {body}
      </Typography>
      {children ? (
        <Box sx={{ mt: 1.75, pt: 1.75, borderTop: "1px solid", borderColor: "divider" }}>
          {children}
        </Box>
      ) : null}
    </Paper>
  );
}

function Row({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <Box
      component="li"
      sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0, py: 0.75 }}
    >
      {icon}
      <Typography
        variant="body2"
        sx={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
      >
        {label}
      </Typography>
    </Box>
  );
}

export default function LinkSpine({
  lane,
  copy,
  heroRail,
}: {
  lane: LandingLane;
  copy: LandingStrings;
  /** Khoá thật đang dùng cho hero — cho đường link và hai bài đầu của phía học sinh. */
  heroRail: HeroRailData | null;
}) {
  const { locale } = useLocale();
  const { shared } = copy;
  const accent = LANE_COLOR[lane];
  // Đường link in ra là đường THẬT của khoá đang hiện trên hero. Catalog rỗng thì
  // lùi về `/courses` — vẫn là một đường mở được, không phải slug bịa.
  const path = heroRail ? `/courses/${heroRail.courseSlug}` : "/courses";

  return (
    <Box>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) 210px minmax(0, 1fr)" },
          alignItems: "stretch",
          mt: 4.5,
        }}
      >
        <Side
          lane={lane}
          lit={lane === "teacher"}
          tag={shared.spineTeacherTag}
          title={shared.spineTeacherTitle}
          body={shared.spineTeacherBody}
        >
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
            <Row
              icon={<UsersIcon size={18} sx={{ flexShrink: 0, color: "primary.main" }} />}
              label={shared.spineTeacherActions[0]}
            />
            <Row
              icon={<UserPlusIcon size={18} sx={{ flexShrink: 0, color: "primary.main" }} />}
              label={shared.spineTeacherActions[1]}
            />
          </Box>
        </Side>

        {/* Sợi chỉ nối hai phía — nằm ngang trên desktop, dọc khi xếp chồng. */}
        <Box
          aria-hidden
          sx={{
            position: "relative",
            display: "grid",
            placeItems: "center",
            minWidth: 0,
            px: { xs: 0, md: 1.5 },
            py: { xs: 2.25, md: 0 },
            "&::before": {
              content: '""',
              position: "absolute",
              borderColor: `${accent}.200`,
              transition: "border-color 0.4s ease",
              inset: { xs: "0 auto 0 50%", md: "50% 6px auto 6px" },
              borderTop: { xs: 0, md: "2px dashed" },
              borderLeft: { xs: "2px dashed", md: 0 },
            },
          }}
        >
          <Typography
            component="span"
            // Slug thật dài hơn cột nhiều (`cong-dan-toan-cau-thich-ung-bien-
            // doi-khi-hau` — đo trên máy 2026-08-15): không kẹp thì chip tràn ra
            // và đè lên thẻ bên cạnh. Cắt bằng ellipsis, giữ đường đầy đủ ở
            // `title` cho ai rê chuột.
            title={path}
            sx={{
              position: "relative",
              display: "block",
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              px: 1.5,
              py: 0.75,
              borderRadius: `${tokens.radius.pill}px`,
              border: "1px solid",
              borderColor: `${accent}.200`,
              bgcolor: "background.paper",
              fontFamily: "var(--font-mono)",
              fontSize: "0.7rem",
              color: `${accent}.dark`,
              whiteSpace: "nowrap",
              transition: "border-color 0.4s ease, color 0.4s ease",
            }}
          >
            {path}
          </Typography>
        </Box>

        <Side
          lane={lane}
          lit={lane === "student"}
          tag={shared.spineStudentTag}
          title={shared.spineStudentTitle}
          body={shared.spineStudentBody}
        >
          {heroRail && heroRail.lessons.length > 0 ? (
            <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
              {heroRail.lessons.slice(0, 2).map((lesson) => (
                <Row
                  key={lesson.id}
                  icon={<LessonTypeIcon type={lesson.type} size={18} tile={false} />}
                  label={resolveLocale(lesson.title, locale)}
                />
              ))}
            </Box>
          ) : null}
        </Side>
      </Box>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" },
          gap: { xs: 2, md: 2.5 },
          mt: 4.25,
          pt: 3.25,
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        {shared.spineTruths.map((truth) => (
          <Box key={truth.title}>
            <Typography sx={{ fontWeight: 700, fontSize: "0.92rem" }}>{truth.title}</Typography>
            <Typography variant="body2" sx={{ mt: 0.5, color: "text.secondary" }}>
              {truth.body}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
