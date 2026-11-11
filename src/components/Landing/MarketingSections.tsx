"use client";

import { Box, Button, Typography } from "@mui/material";
import Link from "next/link";
import { useBrand } from "@/brands/BrandContext";
import { useLocale, useTranslation } from "@/contexts/LocaleContext";
import { homeFor } from "@/lib/home-for";
import { formatVnd } from "@/utils/format";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";
import type { LandingStats } from "@/lib/landing-stats";
import WeekStrip from "./WeekStrip";
import { LANDING_COPY, type LandingLane } from "./content";

export interface LandingFeaturedCourse {
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  categoryName: LocalizedString | null;
  enrollCount: number;
}

export interface LandingPlan {
  key: string;
  name: string;
  monthlyAmount: number | null;
  badge?: string | null;
  seatCap?: number | null;
}

export interface MarketingSectionsProps {
  lane: LandingLane;
  viewerRole: string | null;
  featured?: LandingFeaturedCourse[];
  plans?: LandingPlan[];
  stats?: LandingStats;
}

/**
 * Các dải nội dung marketing dưới hero theo board thiết kế (D-444).
 * 7 khối: Topbar -> Hero -> WeekStrip -> Featured Courses -> Pricing -> Closing -> Footer.
 */
export default function MarketingSections({
  lane,
  viewerRole,
  featured = [],
  plans = [],
}: MarketingSectionsProps) {
  const { locale } = useLocale();
  const { t } = useTranslation();
  const brand = useBrand();
  const copy = LANDING_COPY[locale];
  const laneCopy = copy[lane];

  // CTA nút chính theo vai trò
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

  return (
    <Box sx={{ width: "100%", minWidth: 0 }}>
      {/* 1. Mốc thời gian một tuần / một ngày */}
      <WeekStrip title={laneCopy.weekTitle} milestones={laneCopy.week} />

      {/* 2. Khoá học đang mở */}
      <Box
        component="section"
        id="courses"
        sx={{
          py: { xs: 6, md: 10 },
          width: "100%",
          maxWidth: 1240,
          mx: "auto",
          px: { xs: 2.5, sm: 4, md: 5 },
          display: "flex",
          flexDirection: "column",
          gap: 4,
          minWidth: 0,
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 2,
            minWidth: 0,
          }}
        >
          <Typography
            component="h2"
            variant="h4"
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              minWidth: 0,
            }}
          >
            {copy.shared.coursesTitle}
          </Typography>
          <Button
            component={Link}
            href="/courses"
            variant="text"
            sx={{
              color: "var(--lh-action-primary, primary.main)",
              fontWeight: 600,
              textTransform: "none",
            }}
          >
            {copy.shared.coursesAll}
          </Button>
        </Box>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))",
            gap: 3,
            minWidth: 0,
          }}
        >
          {featured.slice(0, 3).map((course, idx) => {
            const catName = course.categoryName ? resolveLocale(course.categoryName, locale) : null;
            const coverWash =
              idx === 1
                ? "var(--lh-info-wash, rgba(14, 165, 233, 0.12))"
                : idx === 2
                  ? "var(--lh-gold-wash, rgba(234, 179, 8, 0.12))"
                  : "var(--lh-wash-strong, rgba(20, 184, 166, 0.12))";
            const coverColor =
              idx === 1
                ? "var(--lh-info, #0284c7)"
                : idx === 2
                  ? "var(--lh-gold, #ca8a04)"
                  : "var(--lh-action-primary-strong, #0f766e)";

            return (
              <Box
                key={course.slug}
                component={Link}
                href={`/courses/${course.slug}`}
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 1.5,
                  p: 2.5,
                  borderRadius: "var(--lh-radius-card)",
                  bgcolor: "var(--lh-surface-card, background.paper)",
                  boxShadow: "0 0 0 1px var(--lh-border-subtle, rgba(0, 0, 0, 0.08))",
                  textDecoration: "none",
                  color: "inherit",
                  minWidth: 0,
                  transition: "transform 0.16s ease, box-shadow 0.16s ease",
                  "&:hover": {
                    transform: "translateY(-2px)",
                    boxShadow: 2,
                  },
                }}
              >
                <Box
                  sx={{
                    minHeight: 120,
                    borderRadius: "calc(var(--lh-radius-card) - 6px)",
                    bgcolor: coverWash,
                    color: coverColor,
                    p: 1.75,
                    display: "flex",
                    alignItems: "flex-end",
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    lineHeight: 1.2,
                    minWidth: 0,
                  }}
                >
                  <Typography variant="h5" component="div" sx={{ fontWeight: 700, minWidth: 0 }}>
                    {catName || course.title.slice(0, 12)}
                  </Typography>
                </Box>
                <Typography
                  component="h3"
                  variant="subtitle1"
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    lineHeight: 1.35,
                    minWidth: 0,
                  }}
                >
                  {course.title}
                </Typography>
                <Typography variant="caption" sx={{ color: "text.secondary", minWidth: 0 }}>
                  {t("landing.featured.students", { n: course.enrollCount })}
                </Typography>
              </Box>
            );
          })}
        </Box>
      </Box>

      {/* 3. Tiền (Pricing) */}
      {lane === "teacher" ? (
        <Box
          component="section"
          id="price"
          sx={{
            bgcolor: "var(--lh-surface-raised, rgba(0, 0, 0, 0.02))",
            py: { xs: 6, md: 10 },
          }}
        >
          <Box
            sx={{
              width: "100%",
              maxWidth: 1240,
              mx: "auto",
              px: { xs: 2.5, sm: 4, md: 5 },
              display: "flex",
              flexDirection: "column",
              gap: 4,
              minWidth: 0,
            }}
          >
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25, minWidth: 0 }}>
              <Typography
                component="h2"
                variant="h4"
                sx={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  maxWidth: "24ch",
                  minWidth: 0,
                }}
              >
                {laneCopy.moneyTitle}
              </Typography>
              <Typography
                variant="body1"
                sx={{
                  color: "text.secondary",
                  maxWidth: "54ch",
                  lineHeight: 1.6,
                  minWidth: 0,
                }}
              >
                {laneCopy.moneySub}
              </Typography>
            </Box>

            {/* Bảng gói kiểu ledger */}
            <Box
              sx={{
                "--lh-margin-w": { xs: "90px", sm: "144px" },
                display: "flex",
                flexDirection: "column",
                minWidth: 0,
              }}
            >
              {plans.map((p, index) => {
                const isLast = index === plans.length - 1;
                const formattedPrice =
                  p.monthlyAmount && p.monthlyAmount > 0
                    ? `${formatVnd(p.monthlyAmount, locale)} ${copy.shared.planPerMonth}`
                    : copy.shared.planFree;
                const seatsText = p.seatCap
                  ? `${p.seatCap} ${copy.shared.planSeats}`
                  : `15 ${copy.shared.planSeats}`;

                return (
                  <Box
                    key={p.key}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "var(--lh-margin-w) minmax(0, 1fr)",
                      minWidth: 0,
                    }}
                  >
                    <Box
                      sx={{
                        py: 2.25,
                        pr: { xs: 1.5, sm: 2 },
                        textAlign: "right",
                        borderRight: "2px solid",
                        borderColor: "var(--lh-margin-rule, #ef4444)",
                        fontWeight: 600,
                        minWidth: 0,
                      }}
                    >
                      <Typography
                        component="span"
                        variant="body2"
                        sx={{ fontWeight: 600, minWidth: 0 }}
                      >
                        {seatsText}
                      </Typography>
                    </Box>
                    <Box
                      sx={{
                        py: 2.25,
                        pl: { xs: 2, sm: 3 },
                        borderBottom: isLast ? "none" : "1px solid",
                        borderColor: "divider",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 2,
                        minWidth: 0,
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          component="h3"
                          variant="subtitle1"
                          sx={{
                            fontFamily: "var(--font-display)",
                            fontWeight: 700,
                            m: 0,
                            minWidth: 0,
                          }}
                        >
                          {p.name}
                        </Typography>
                        {p.badge && (
                          <Typography
                            variant="caption"
                            sx={{ color: "text.secondary", mt: 0.25, display: "block" }}
                          >
                            {p.badge}
                          </Typography>
                        )}
                      </Box>
                      <Typography
                        variant="body1"
                        sx={{ fontWeight: 700, whiteSpace: "nowrap", minWidth: 0 }}
                      >
                        {formattedPrice}
                      </Typography>
                    </Box>
                  </Box>
                );
              })}
            </Box>

            <Button
              component={Link}
              href="/pricing"
              variant="text"
              sx={{
                alignSelf: "flex-start",
                color: "var(--lh-action-primary, primary.main)",
                fontWeight: 600,
                textTransform: "none",
              }}
            >
              {copy.teacher.compare}
            </Button>
          </Box>
        </Box>
      ) : (
        <Box
          component="section"
          sx={{
            bgcolor: "var(--lh-surface-raised, rgba(0, 0, 0, 0.02))",
            py: { xs: 6, md: 8 },
          }}
        >
          <Box
            sx={{
              width: "100%",
              maxWidth: 1240,
              mx: "auto",
              px: { xs: 2.5, sm: 4, md: 5 },
              display: "flex",
              flexDirection: "column",
              gap: 1.25,
              minWidth: 0,
            }}
          >
            <Typography
              component="h2"
              variant="h4"
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                minWidth: 0,
              }}
            >
              {laneCopy.moneyTitle}
            </Typography>
            <Typography
              variant="body1"
              sx={{
                color: "text.secondary",
                maxWidth: "54ch",
                lineHeight: 1.6,
                minWidth: 0,
              }}
            >
              {laneCopy.moneySub}
            </Typography>
          </Box>
        </Box>
      )}

      {/* 4. Lời mời cuối */}
      <Box
        component="section"
        sx={{
          py: { xs: 8, md: 11 },
          width: "100%",
          maxWidth: 1240,
          mx: "auto",
          px: { xs: 2.5, sm: 4, md: 5 },
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 2.5,
          minWidth: 0,
        }}
      >
        <Typography
          component="h2"
          variant="h3"
          sx={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            maxWidth: "20ch",
            minWidth: 0,
          }}
        >
          {laneCopy.closeTitle}
        </Typography>
        <Typography
          variant="body1"
          sx={{
            color: "text.secondary",
            maxWidth: "54ch",
            lineHeight: 1.6,
            minWidth: 0,
          }}
        >
          {laneCopy.closeBody}
        </Typography>
        <Button
          component={Link}
          href={primaryCtaHref}
          variant="contained"
          size="large"
          sx={{
            mt: 1,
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
                lane === "teacher" ? "var(--lh-action-primary-strong, primary.dark)" : "#b91c1c",
            },
          }}
        >
          {primaryCtaLabel}
        </Button>
      </Box>

      {/* 5. Chân trang của landing */}
      <Box
        component="footer"
        sx={{
          borderTop: "1px solid",
          borderColor: "var(--lh-border-subtle, divider)",
          py: 3.5,
        }}
      >
        <Box
          sx={{
            width: "100%",
            maxWidth: 1240,
            mx: "auto",
            px: { xs: 2.5, sm: 4, md: 5 },
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 2,
            color: "text.secondary",
            minWidth: 0,
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0 }}>
            {brand.siteName}
          </Typography>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 2.5,
              flexWrap: "wrap",
              minWidth: 0,
            }}
          >
            <Button
              component={Link}
              href="/help"
              variant="text"
              sx={{ color: "text.secondary", p: 0, minWidth: 0, textTransform: "none" }}
            >
              {copy.shared.fHelp}
            </Button>
            <Button
              component={Link}
              href="/terms"
              variant="text"
              sx={{ color: "text.secondary", p: 0, minWidth: 0, textTransform: "none" }}
            >
              {copy.shared.fTerms}
            </Button>
            <Button
              component={Link}
              href="/privacy"
              variant="text"
              sx={{ color: "text.secondary", p: 0, minWidth: 0, textTransform: "none" }}
            >
              {copy.shared.fPrivacy}
            </Button>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
