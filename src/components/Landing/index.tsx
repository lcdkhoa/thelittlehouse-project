// ─── Landing — the signed-out root page ──────────────────────────────────────
// Chỉ khách chưa đăng nhập tới được đây: `app/page.tsx` redirect người đã đăng
// nhập về `/courses`. Vì vậy KHÔNG có nhánh "Học tiếp chỗ dở" — dải dưới hero
// luôn là "Khoá học nổi bật" (MarketingSections).
//
// Hero mở bằng **rãnh chương của một khoá học có thật** thay cho ảnh mascot toàn
// màn hình (D-354 pha 5): người mới thấy ngay sản phẩm làm gì. Mascot vẫn còn,
// nhưng ở dải giới thiệu bên dưới. Ba con số bên trái đến từ `landing-stats.ts`
// (đếm từ DB) — không con số nào viết cứng trong copy.
"use client";

import { Box, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { AUTH } from "@/configs/constants";
import { useLocale } from "@/contexts/LocaleContext";
import type { LandingStats } from "@/lib/landing-stats";
import HeroChapterRail, { type HeroRailData } from "./HeroChapterRail";
import MarketingSections, {
  type LandingFeaturedCourse,
  type LandingPlan,
} from "./MarketingSections";
import MascotFigure from "./MascotFigure";
import WeatherScene from "./WeatherScene";
import { DEFAULT_CLIP, LANDING_COPY } from "./content";

/** Số nền khi trang được render mà không có dữ liệu (test, storybook, DB hỏng). */
const STATS_WHEN_UNKNOWN: LandingStats = { subjectCount: 20, levelCount: 6, freeStudentCap: 15 };

export default function Landing({
  featured = [],
  plans = [],
  stats = STATS_WHEN_UNKNOWN,
  heroRail = null,
}: {
  featured?: LandingFeaturedCourse[];
  plans?: LandingPlan[];
  stats?: LandingStats;
  heroRail?: HeroRailData | null;
}) {
  const { locale } = useLocale();
  const copy = LANDING_COPY[locale];

  const statItems = [
    { value: stats.subjectCount, label: copy.statSubjects },
    { value: stats.levelCount, label: copy.statLevels },
    { value: stats.freeStudentCap, label: copy.statFreeStudents },
  ];

  return (
    <Box sx={{ position: "relative", color: "text.primary", bgcolor: "background.default" }}>
      <Box sx={{ position: "relative", overflow: "hidden" }}>
        {/* Bầu trời theo giờ, giữ lại từ hero cũ — nền, không phải nội dung. */}
        <WeatherScene isDay />

        <Box sx={{ position: "relative", zIndex: 3, display: "flex", flexDirection: "column" }}>
          {/* ── Top bar ── Landing không có Header toàn cục nên tự dựng. */}
          <Box
            component="header"
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              px: { xs: 2.5, sm: 5 },
              py: 2.5,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
              <Image
                src="/icon.ico"
                alt="Ngoi Nha Nho"
                width={60}
                height={60}
                style={{ objectFit: "contain" }}
              />
              <Typography
                sx={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 800,
                  fontSize: "1.1rem",
                  letterSpacing: "-0.02em",
                }}
              >
                Ngôi Nhà Nhỏ
              </Typography>
            </Box>
            <UtilityControls notifications={false} account={false} frosted sx={{ gap: 1.25 }} />
          </Box>

          {/* ── Hero: lời mời bên trái, buổi học có thật bên phải ── */}
          <Box
            component="main"
            sx={{
              width: "100%",
              maxWidth: 1180,
              mx: "auto",
              px: { xs: 3, md: 6 },
              pt: { xs: 3, md: 5 },
              pb: { xs: 6, md: 9 },
              display: "flex",
              flexDirection: { xs: "column", md: "row" },
              alignItems: { xs: "stretch", md: "center" },
              gap: { xs: 4, md: 7 },
            }}
          >
            <Box sx={{ flex: 1, minWidth: 0, maxWidth: 560 }}>
              <Typography
                sx={{
                  color: "primary.main",
                  fontWeight: 700,
                  fontSize: "0.8rem",
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                }}
              >
                {copy.eyebrow}
              </Typography>

              <Typography
                component="h1"
                sx={{
                  mt: 1.5,
                  fontFamily: "var(--font-display)",
                  fontWeight: 800,
                  fontSize: "clamp(2rem, 4vw, 3rem)",
                  letterSpacing: "-0.02em",
                  lineHeight: 1.1,
                }}
              >
                {copy.headline}{" "}
                <Box component="em" sx={{ fontStyle: "normal", color: "primary.main" }}>
                  {copy.headlineEmphasis}
                </Box>
              </Typography>

              <Typography sx={{ mt: 2.5, color: "text.secondary", maxWidth: "48ch" }}>
                {copy.subline}
              </Typography>

              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mt: 3.5 }}>
                <ModernButton
                  component={Link}
                  href={AUTH.routes.signUp}
                  size="large"
                  withArrow
                  sx={{ px: 3.5, py: 1.3 }}
                >
                  {copy.ctaPrimary}
                </ModernButton>
                <ModernButton
                  component={Link}
                  href="/courses"
                  size="large"
                  buttonVariant="secondary"
                  sx={{ px: 3.5, py: 1.3 }}
                >
                  {copy.ctaSecondary}
                </ModernButton>
              </Box>

              {/* Ba con số — giá trị từ DB, nhãn từ copy. Lưới ba cột chứ không
                  phải flex-wrap: nhãn tiếng Việt dài nên wrap sẽ xuống 2+1 và
                  để lại một khoảng chết ngay giữa hero (đo tận mắt). */}
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(3, 1fr)" },
                  columnGap: { xs: 2, sm: 3 },
                  rowGap: 2.5,
                  mt: 4.5,
                  pt: 3.5,
                  borderTop: "1px solid",
                  borderColor: "divider",
                }}
              >
                {statItems.map((stat) => (
                  <Box key={stat.label}>
                    <Typography
                      sx={{
                        fontFamily: "var(--font-display)",
                        fontWeight: 800,
                        fontSize: "1.75rem",
                        lineHeight: 1,
                        color: "primary.main",
                      }}
                    >
                      {stat.value}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ mt: 0.75, color: "text.secondary", lineHeight: 1.35 }}
                    >
                      {stat.label}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>

            <Box
              sx={{
                flex: 1,
                minWidth: 0,
                display: "flex",
                justifyContent: { xs: "flex-start", md: "flex-end" },
              }}
            >
              <HeroChapterRail
                data={heroRail}
                chapterLabel={copy.chapter}
                lessonsLabel={copy.lessons}
              />
            </Box>
          </Box>
        </Box>
      </Box>

      {/* ── Dải giới thiệu: đây mới là chỗ của mascot (spec §4) ── */}
      <Box
        sx={{
          maxWidth: 1180,
          mx: "auto",
          px: { xs: 3, md: 6 },
          py: { xs: 5, md: 7 },
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          alignItems: "center",
          gap: { xs: 3, md: 6 },
        }}
      >
        <MascotFigure
          src={DEFAULT_CLIP}
          label="Ngoi Nha Nho mascot"
          sx={{
            width: { xs: "min(60vw, 220px)", md: "clamp(200px, 22vw, 300px)" },
            height: { xs: "min(34vh, 240px)", md: 300 },
            flexShrink: 0,
          }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h2"
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: "clamp(1.4rem, 2.4vw, 1.9rem)",
              letterSpacing: "-0.01em",
            }}
          >
            {copy.introTitle}
          </Typography>
          <Typography sx={{ mt: 1.5, color: "text.secondary", maxWidth: "56ch" }}>
            {copy.introBody}
          </Typography>
        </Box>
      </Box>

      {/* ── Marketing sections (features · featured courses · pricing · CTA) ── */}
      <MarketingSections featured={featured} plans={plans} />
    </Box>
  );
}
