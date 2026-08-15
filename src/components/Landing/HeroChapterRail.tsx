"use client";

// ─── Rãnh chương trên hero landing (D-354 pha 5) ─────────────────────────────
// Spec §4: hero mở bằng "vật đặc trưng nhất của sản phẩm" — rãnh chương đang
// học — thay cho ảnh minh hoạ tĩnh.
//
// ⚠ Cố ý KHÔNG dùng lại `PlayerRail`. Nó đòi `modules`/`currentLessonId`/
// `preview`/`simulate`/`guestShareToken`/`showNotes`… và render link vào
// `/learn`, thứ khách chưa đăng nhập không mở được. Bơm dữ liệu giả vào nó để
// làm marketing là đúng thứ CLAUDE.md cấm. Ở đây là component THUẦN TRÌNH BÀY
// nhưng **dữ liệu thật** (một khoá công khai thật, chương đầu thật, bài thật),
// và dùng lại primitive chung `LessonTypeIcon` thay vì vẽ lại bộ icon.
import { Box, Paper, Typography } from "@mui/material";
import Link from "next/link";
import LessonTypeIcon, { type LessonType } from "@/components/LessonTypeIcon";
import { useLocale } from "@/contexts/LocaleContext";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";

export interface HeroRailLesson {
  id: string;
  title: LocalizedString | string;
  type: LessonType;
  /** Thời lượng ước tính; `null` = chưa đặt ⇒ KHÔNG in gì. */
  durationMinutes: number | null;
}

export interface HeroRailData {
  courseSlug: string;
  courseTitle: LocalizedString | string;
  moduleTitle: LocalizedString | string;
  /** Số thứ tự chương hiển thị (1-based). */
  moduleIndex: number;
  /** Tổng số bài của chương — có thể lớn hơn số dòng hiển thị. */
  lessonCount: number;
  lessons: HeroRailLesson[];
}

export default function HeroChapterRail({
  data,
  chapterLabel,
  lessonsLabel,
  footNote,
}: {
  data: HeroRailData | null;
  /** "Chương" / "Chapter". */
  chapterLabel: string;
  /** "bài" / "lessons". */
  lessonsLabel: string;
  /** Dòng chân thẻ (D-387) — bỏ trống thì không in gì, thẻ giữ hình dạng cũ. */
  footNote?: string;
}) {
  const { locale } = useLocale();

  // Danh mục rỗng (DB chưa seed, hoặc chưa có khoá công khai nào) ⇒ không render
  // gì. Hero vẫn đứng được bằng chữ + ba con số; một thẻ rỗng thì không.
  if (!data || data.lessons.length === 0) return null;

  const courseTitle = resolveLocale(data.courseTitle, locale);
  const moduleTitle = resolveLocale(data.moduleTitle, locale);

  return (
    <Paper
      component={Link}
      href={`/courses/${data.courseSlug}`}
      elevation={0}
      aria-label={courseTitle}
      sx={{
        display: "block",
        textDecoration: "none",
        color: "inherit",
        width: "100%",
        maxWidth: 420,
        p: { xs: 2, sm: 2.5 },
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 3,
        bgcolor: "background.paper",
        transition: "transform 200ms cubic-bezier(0.2,0.8,0.2,1), box-shadow 200ms",
        "&:hover": { transform: "translateY(-2px)", boxShadow: 3 },
        "@media (prefers-reduced-motion: reduce)": {
          transition: "none",
          "&:hover": { transform: "none" },
        },
      }}
    >
      <Typography
        variant="caption"
        title={courseTitle}
        sx={{
          display: "-webkit-box",
          WebkitBoxOrient: "vertical",
          WebkitLineClamp: 1,
          overflow: "hidden",
          color: "text.secondary",
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          fontWeight: 700,
        }}
      >
        {courseTitle}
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
          {chapterLabel} {data.moduleIndex} · {moduleTitle}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
          {data.lessonCount} {lessonsLabel}
        </Typography>
      </Box>

      <Box component="ul" sx={{ listStyle: "none", m: 0, mt: 1.5, p: 0 }}>
        {data.lessons.map((lesson) => (
          <Box
            component="li"
            key={lesson.id}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.25,
              py: 1,
              borderTop: "1px solid",
              borderColor: "divider",
              "&:first-of-type": { borderTop: "none" },
            }}
          >
            <LessonTypeIcon type={lesson.type} size={18} tile={false} />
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
              {resolveLocale(lesson.title, locale)}
            </Typography>
            {/* Thời lượng chưa đặt thì im lặng — "null phút" là thứ người dùng
                nhìn thấy nếu ai đó nội suy chuỗi mà không kiểm. */}
            {lesson.durationMinutes ? (
              <Typography
                variant="caption"
                sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
              >
                {lesson.durationMinutes}′
              </Typography>
            ) : null}
          </Box>
        ))}
      </Box>

      {footNote ? (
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
          {footNote}
        </Typography>
      ) : null}
    </Paper>
  );
}
