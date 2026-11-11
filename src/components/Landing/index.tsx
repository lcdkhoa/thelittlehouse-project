"use client";

import { Box, Button, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { useBrand } from "@/brands/BrandContext";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { useLocale } from "@/contexts/LocaleContext";
import { homeFor } from "@/lib/home-for";
import type { LandingStats } from "@/lib/landing-stats";
import GradebookProofCard from "./GradebookProofCard";
import GradedPaperCard from "./GradedPaperCard";
import LaneDoors from "./LaneDoors";
import MarketingSections, {
  type LandingFeaturedCourse,
  type LandingPlan,
} from "./MarketingSections";
import { formatProof, LANDING_COPY, LANE_COLOR, type LandingLane } from "./content";

/** Số nền khi trang được render mà không có dữ liệu (test, storybook, DB hỏng). */
const STATS_WHEN_UNKNOWN: LandingStats = { subjectCount: 20, levelCount: 6, freeStudentCap: 15 };

export interface LandingProps {
  lane?: LandingLane;
  viewerRole?: string | null;
  featured?: LandingFeaturedCourse[];
  plans?: LandingPlan[];
  stats?: LandingStats;
}

/**
 * Landing — áo hai làn theo board thiết kế (D-444).
 * Không có state đổi làn bên trong: làn được quyết định bởi prop `lane`
 * (chọn qua URL /teaching hoặc /learning).
 */
export default function Landing({
  lane = "teacher",
  viewerRole = null,
  featured = [],
  plans = [],
  stats = STATS_WHEN_UNKNOWN,
}: LandingProps) {
  const { locale } = useLocale();
  const brand = useBrand();
  const copy = LANDING_COPY[locale];
  const laneCopy = copy[lane];
  const accent = LANE_COLOR[lane];

  // Nút chính theo vai trò của người xem
  let primaryCtaHref = lane === "teacher" ? "/signup" : "/courses";
  let primaryCtaLabel = laneCopy.cta;
  if (viewerRole) {
    primaryCtaHref = homeFor(viewerRole);
    if (viewerRole === "teacher") {
      primaryCtaLabel = copy.shared.ctaTeacherHome;
    } else if (viewerRole === "student") {
      primaryCtaLabel = copy.shared.ctaStudentHome;
    } else if (viewerRole === "admin") {
      primaryCtaLabel = copy.shared.ctaAdminHome;
    }
  }

  let secondaryCtaHref = "/courses";
  const secondaryCtaLabel = laneCopy.cta2;
  if (lane === "student" && !viewerRole) {
    secondaryCtaHref = "/login";
  }

  const proofText = formatProof(laneCopy.proof, stats);

  return (
    <Box
      sx={{
        position: "relative",
        color: "text.primary",
        bgcolor: "background.default",
        minWidth: 0,
      }}
    >
      {/* Mái nhà — sợi chỉ màu của làn đang đứng, chạy hết mép trên trang. */}
      <Box
        sx={{
          height: 4,
          bgcolor: `${accent}.main`,
          transition: "background-color 0.4s ease",
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        }}
      />

      {/* ── Top bar: tự dựng vì landing ẩn header toàn cục ── */}
      <Box
        component="header"
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          flexWrap: "wrap",
          px: { xs: 2.5, sm: 5 },
          py: 2,
          borderBottom: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          minWidth: 0,
        }}
      >
        <Box
          component={Link}
          href="/"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 1.25,
            textDecoration: "none",
            color: "inherit",
            minWidth: 0,
          }}
        >
          <Image
            src="/icon.ico"
            alt={brand.siteName}
            width={36}
            height={36}
            style={{ objectFit: "contain" }}
          />
          <Typography
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 800,
              letterSpacing: "-0.02em",
              minWidth: 0,
            }}
          >
            {brand.siteName}
          </Typography>
        </Box>

        <LaneDoors
          currentLane={lane}
          teacherLabel={copy.shared.doorTeacher}
          studentLabel={copy.shared.doorStudent}
          groupLabel={copy.shared.doors}
        />

        <Box
          component="nav"
          aria-label={copy.shared.navLabel}
          sx={{
            display: { xs: "none", md: "flex" },
            alignItems: "center",
            gap: 1.5,
            ml: 2,
            minWidth: 0,
          }}
        >
          <Button
            component={Link}
            href="/courses"
            variant="text"
            sx={{ color: "text.secondary", fontWeight: 500, textTransform: "none" }}
          >
            {copy.shared.navCourses}
          </Button>
          {lane === "teacher" && (
            <Button
              component={Link}
              href="/pricing"
              variant="text"
              sx={{ color: "text.secondary", fontWeight: 500, textTransform: "none" }}
            >
              {copy.shared.navPricing}
            </Button>
          )}
        </Box>

        <Box sx={{ ml: "auto", minWidth: 0 }}>
          <UtilityControls />
        </Box>
      </Box>

      {/* ── Hero: 2 cột trên máy tính, xếp dọc trên điện thoại ── */}
      <Box
        component="main"
        sx={{
          width: "100%",
          maxWidth: 1240,
          mx: "auto",
          px: { xs: 2.5, sm: 4, md: 5 },
          py: { xs: 6, md: 10 },
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(440px, 100%), 1fr))",
          gap: { xs: 5, md: 8 },
          alignItems: "center",
          minWidth: 0,
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
          <Typography
            component="h1"
            variant="h2"
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 800,
              lineHeight: 1.15,
              whiteSpace: "pre-line",
              minWidth: 0,
            }}
          >
            {laneCopy.h1}
          </Typography>
          <Typography
            variant="h6"
            sx={{
              color: "text.secondary",
              fontWeight: 400,
              lineHeight: 1.6,
              maxWidth: "54ch",
              minWidth: 0,
            }}
          >
            {laneCopy.sub}
          </Typography>

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              flexWrap: "wrap",
              minWidth: 0,
            }}
          >
            <Button
              component={Link}
              href={primaryCtaHref}
              variant="contained"
              size="large"
              sx={{
                px: 3.5,
                py: 1.5,
                fontWeight: 600,
                borderRadius: "var(--lh-radius-control)",
                textTransform: "none",
                bgcolor:
                  lane === "teacher"
                    ? "var(--lh-action-primary, primary.main)"
                    : "var(--lh-pen, #dc2626)",
                color: "#fff",
                "&:hover": {
                  bgcolor:
                    lane === "teacher"
                      ? "var(--lh-action-primary-strong, primary.dark)"
                      : "#b91c1c",
                },
              }}
            >
              {primaryCtaLabel}
            </Button>
            <Button
              component={Link}
              href={secondaryCtaHref}
              variant="text"
              size="large"
              sx={{
                px: 2.5,
                py: 1.5,
                fontWeight: 600,
                color: "text.secondary",
                textTransform: "none",
                "&:hover": {
                  bgcolor: "action.hover",
                },
              }}
            >
              {secondaryCtaLabel}
            </Button>
          </Box>

          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              maxWidth: "46ch",
              lineHeight: 1.5,
              minWidth: 0,
            }}
          >
            {proofText}
          </Typography>
        </Box>

        <Box
          sx={{
            display: "flex",
            justifyContent: { xs: "flex-start", md: "flex-end" },
            minWidth: 0,
          }}
        >
          {lane === "teacher" ? (
            <GradebookProofCard copy={copy} seatCap={stats.freeStudentCap} />
          ) : (
            <GradedPaperCard copy={copy} />
          )}
        </Box>
      </Box>

      {/* ── Các dải marketing bên dưới hero ── */}
      <MarketingSections
        lane={lane}
        viewerRole={viewerRole}
        featured={featured}
        plans={plans}
        stats={stats}
      />
    </Box>
  );
}
