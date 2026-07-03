"use client";

import {
  ArrowForward,
  OndemandVideoOutlined,
  TranslateOutlined,
  TrendingUpOutlined,
  WorkspacePremiumOutlined,
  SchoolOutlined,
} from "@mui/icons-material";
import { Box, Button, Chip, Stack, Typography } from "@mui/material";
import Link from "next/link";
import type { ComponentType } from "react";
import type { SvgIconProps } from "@mui/material";
import ActionButton from "@/components/Buttons/ActionButton";
import { AUTH } from "@/configs/constants";
import { useLocale, useTranslation } from "@/contexts/LocaleContext";
import { formatVnd } from "@/utils/format";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";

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
}

const FEATURES: { key: string; icon: ComponentType<SvgIconProps> }[] = [
  { key: "interactive", icon: OndemandVideoOutlined },
  { key: "progress", icon: TrendingUpOutlined },
  { key: "certificate", icon: WorkspacePremiumOutlined },
  { key: "bilingual", icon: TranslateOutlined },
];

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <Box sx={{ textAlign: "center", mb: 5, px: 2 }}>
      <Typography variant="h2" sx={{ mb: 1.5, fontSize: { xs: "1.75rem", md: "2.125rem" } }}>
        {title}
      </Typography>
      <Typography variant="subtitle1" color="text.secondary" sx={{ maxWidth: 560, mx: "auto" }}>
        {subtitle}
      </Typography>
    </Box>
  );
}

/**
 * Marketing sections under the landing hero (signed-out only): feature grid,
 * featured courses, pricing teaser and the final signup CTA. Data comes from
 * the server page; every list degrades gracefully to hidden when empty.
 */
export default function MarketingSections({
  featured,
  plans,
}: {
  featured: LandingFeaturedCourse[];
  plans: LandingPlan[];
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();

  return (
    <Box sx={{ position: "relative", zIndex: 3, bgcolor: "background.default" }}>
      {/* ── Features ── */}
      <Box component="section" sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 }, py: 10 }}>
        <SectionHeading
          title={t("landing.features.heading")}
          subtitle={t("landing.features.subheading")}
        />
        <Box
          sx={{
            display: "grid",
            gap: 3,
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(4, 1fr)" },
          }}
        >
          {FEATURES.map(({ key, icon: Icon }) => (
            <Box
              key={key}
              sx={{
                p: 3,
                borderRadius: "16px",
                border: "1px solid",
                borderColor: "divider",
                bgcolor: "background.paper",
              }}
            >
              <Box
                sx={(theme) => ({
                  width: 44,
                  height: 44,
                  borderRadius: "12px",
                  display: "grid",
                  placeItems: "center",
                  mb: 2,
                  color: "primary.main",
                  bgcolor: `rgba(${(theme.vars || theme).palette.primary.mainChannel} / 0.1)`,
                })}
              >
                <Icon sx={{ fontSize: 24 }} />
              </Box>
              <Typography variant="h5" sx={{ mb: 1 }}>
                {t(`landing.features.${key}.title`)}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t(`landing.features.${key}.desc`)}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>

      {/* ── Featured courses ── */}
      {featured.length > 0 ? (
        <Box
          component="section"
          sx={{ bgcolor: "background.body", borderBlock: "1px solid", borderColor: "divider" }}
        >
          <Box sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 }, py: 10 }}>
            <SectionHeading
              title={t("landing.featured.heading")}
              subtitle={t("landing.featured.subheading")}
            />
            <Box
              sx={{
                display: "grid",
                gap: 3,
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(4, 1fr)" },
              }}
            >
              {featured.map((course) => (
                <Box
                  key={course.slug}
                  component={Link}
                  href={`/courses/${course.slug}`}
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    textDecoration: "none",
                    color: "inherit",
                    borderRadius: "16px",
                    overflow: "hidden",
                    border: "1px solid",
                    borderColor: "divider",
                    bgcolor: "background.paper",
                    transition: "all 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
                    "&:hover": { transform: "translateY(-4px)", borderColor: "primary.main" },
                    "@media (prefers-reduced-motion: reduce)": { transition: "none" },
                  }}
                >
                  <Box sx={{ aspectRatio: "16/9", overflow: "hidden" }}>
                    {course.coverImage ? (
                      <Box
                        sx={{
                          width: "100%",
                          height: "100%",
                          backgroundImage: `url(${course.coverImage})`,
                          backgroundSize: "cover",
                          backgroundPosition: "center",
                        }}
                      />
                    ) : (
                      <Box
                        sx={{
                          width: "100%",
                          height: "100%",
                          background: "var(--lh-media-gradient)",
                          display: "grid",
                          placeItems: "center",
                          color: "primary.main",
                        }}
                      >
                        <SchoolOutlined sx={{ fontSize: 40, opacity: 0.5 }} />
                      </Box>
                    )}
                  </Box>
                  <Box sx={{ p: 2.5, flex: 1, display: "flex", flexDirection: "column" }}>
                    {course.categoryName ? (
                      <Typography
                        variant="caption"
                        color="primary.main"
                        sx={{ fontWeight: 700, mb: 0.5 }}
                      >
                        {resolveLocale(course.categoryName, locale)}
                      </Typography>
                    ) : null}
                    <Typography variant="h5" sx={{ fontSize: "1.05rem", mb: 1, lineHeight: 1.35 }}>
                      {course.title}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ mt: "auto", fontWeight: 600 }}
                    >
                      {t("landing.featured.students", { n: course.enrollCount })}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
            <Box sx={{ textAlign: "center", mt: 5 }}>
              <Link href="/courses" style={{ textDecoration: "none" }}>
                <Button variant="outlined" endIcon={<ArrowForward />} sx={{ borderRadius: "10px" }}>
                  {t("landing.featured.viewAll")}
                </Button>
              </Link>
            </Box>
          </Box>
        </Box>
      ) : null}

      {/* ── Pricing teaser ── */}
      {plans.length > 0 ? (
        <Box component="section" sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 }, py: 10 }}>
          <SectionHeading
            title={t("landing.pricing.heading")}
            subtitle={t("landing.pricing.subheading")}
          />
          <Box
            sx={{
              display: "grid",
              gap: 3,
              gridTemplateColumns: { xs: "1fr", md: `repeat(${Math.min(plans.length, 3)}, 1fr)` },
              maxWidth: 900,
              mx: "auto",
            }}
          >
            {plans.map((plan) => {
              // Straw is the paid-tier identity color — the top plan wears it.
              const isTop = plan.key === "ultra";
              return (
                <Box
                  key={plan.key}
                  sx={{
                    p: 3.5,
                    borderRadius: "16px",
                    border: isTop ? "2px solid" : "1px solid",
                    borderColor: isTop ? "warning.main" : "divider",
                    bgcolor: "background.paper",
                    textAlign: "center",
                    position: "relative",
                  }}
                >
                  {isTop ? (
                    <Chip
                      size="small"
                      label="ULTRA"
                      sx={{
                        position: "absolute",
                        top: -12,
                        left: "50%",
                        transform: "translateX(-50%)",
                        fontWeight: 800,
                        letterSpacing: "0.06em",
                        bgcolor: "warning.main",
                        color: "warning.contrastText",
                      }}
                    />
                  ) : null}
                  <Typography variant="h5" sx={{ mb: 1.5 }}>
                    {plan.name}
                  </Typography>
                  <Typography variant="h3" component="p" sx={{ mb: 0.5 }}>
                    {plan.monthlyAmount != null && plan.monthlyAmount > 0
                      ? formatVnd(plan.monthlyAmount, locale)
                      : t("landing.pricing.free")}
                  </Typography>
                  {plan.monthlyAmount != null && plan.monthlyAmount > 0 ? (
                    <Typography variant="caption" color="text.secondary">
                      {t("landing.pricing.perMonth")}
                    </Typography>
                  ) : null}
                </Box>
              );
            })}
          </Box>
          <Box sx={{ textAlign: "center", mt: 4 }}>
            <Link href="/pricing" style={{ textDecoration: "none" }}>
              <Button variant="text" endIcon={<ArrowForward />} sx={{ fontWeight: 700 }}>
                {t("landing.pricing.compare")}
              </Button>
            </Link>
          </Box>
        </Box>
      ) : null}

      {/* ── Final CTA ── */}
      <Box component="section" sx={{ px: { xs: 3, md: 6 }, pb: 10 }}>
        <Box
          sx={(theme) => {
            const p = (theme.vars || theme).palette;
            return {
              maxWidth: 1180,
              mx: "auto",
              borderRadius: "24px",
              px: { xs: 3, md: 8 },
              py: { xs: 5, md: 7 },
              textAlign: "center",
              color: p.primary.contrastText,
              background: `linear-gradient(120deg, ${p.primary.dark} 0%, ${p.primary.main} 100%)`,
            };
          }}
        >
          <Typography variant="h2" sx={{ mb: 1.5, fontSize: { xs: "1.75rem", md: "2.125rem" } }}>
            {t("landing.cta.heading")}
          </Typography>
          <Typography variant="subtitle1" sx={{ mb: 4, opacity: 0.9 }}>
            {t("landing.cta.body")}
          </Typography>
          <Link href={AUTH.routes.signUp} style={{ textDecoration: "none" }}>
            <ActionButton
              buttonVariant="primary"
              endIcon={<ArrowForward />}
              sx={(theme) => {
                const p = (theme.vars || theme).palette;
                return {
                  background: p.background.paper,
                  color: p.primary.main,
                  "&:hover": {
                    background: p.background.paper,
                    boxShadow: "0 6px 24px rgba(0,0,0,0.25)",
                  },
                };
              }}
            >
              {t("landing.cta.button")}
            </ActionButton>
          </Link>
        </Box>
      </Box>

      {/* ── Mini footer ── */}
      <Stack
        direction="row"
        sx={{
          justifyContent: "center",
          alignItems: "center",
          gap: 1,
          py: 3,
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography variant="caption" color="text.secondary">
          © {new Date().getFullYear()} Ngôi Nhà Nhỏ
        </Typography>
      </Stack>
    </Box>
  );
}
