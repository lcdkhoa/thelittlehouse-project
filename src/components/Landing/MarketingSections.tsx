"use client";

// ─── Các dải dưới hero landing (D-387) ───────────────────────────────────────
// Thứ tự: chữ ký "một đường link, hai phía" → các phòng trong nhà (tính năng) →
// khoá học đang mở → tiền → lời mời cuối (kèm mascot) → chân trang.
//
// Dải TIỀN là chỗ hai làn khác nhau nhiều nhất, và đó là chủ ý: phía học sinh
// KHÔNG có bảng giá, vì học sinh không trả tiền cho nền tảng ở bất kỳ lớp nào.
// Một bảng giá hiện ra cho người học là nói sai về sản phẩm.
import { ArrowIcon, GraduationCapIcon } from "@/components/icons";
import { Box, Button, Typography } from "@mui/material";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { AUTH } from "@/configs/constants";
import { useLocale, useTranslation } from "@/contexts/LocaleContext";
import { formatVnd } from "@/utils/format";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";
import AudienceFits from "./AudienceFits";
import type { HeroRailData } from "./HeroChapterRail";
import SiteFooter from "@/components/Footer";
import LinkSpine from "./LinkSpine";
import MascotFigure from "./MascotFigure";
import { DEFAULT_CLIP, LANDING_COPY, LANE_COLOR, type LandingLane } from "./content";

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
  /** Nhãn của gói trong DB ("Phổ biến" / "Tốt nhất"); null = không có nhãn. */
  badge?: string | null;
  /** Số ghế học sinh (`max_active_students`); null = gói không đặt giá trị. */
  seatCap?: number | null;
}

function SectionHeading({
  title,
  subtitle,
  accent,
}: {
  title: string;
  subtitle: string;
  accent: "primary" | "secondary";
}) {
  return (
    <Box sx={{ maxWidth: "52ch", mb: 1 }}>
      <Box
        sx={{
          width: 34,
          height: 3,
          borderRadius: 0.5,
          bgcolor: `${accent}.main`,
          transition: "background-color 0.4s ease",
        }}
      />
      <Typography
        variant="h2"
        sx={{ mt: 2, mb: 1.5, fontSize: { xs: "1.6rem", md: "2.05rem" }, textWrap: "balance" }}
      >
        {title}
      </Typography>
      {/* `subtitle1` là weight 600 trong theme — dùng cho câu dẫn dài thì cả
          đoạn trông như tiêu đề phụ in đậm. Câu dẫn là văn xuôi, dùng body1. */}
      <Typography variant="body1" color="text.secondary">
        {subtitle}
      </Typography>
    </Box>
  );
}

/**
 * Marketing sections under the landing hero (signed-out only). Data comes from
 * the server page; every list degrades gracefully to hidden when empty.
 */
export default function MarketingSections({
  lane,
  featured,
  plans,
  heroRail = null,
}: {
  lane: LandingLane;
  featured: LandingFeaturedCourse[];
  plans: LandingPlan[];
  heroRail?: HeroRailData | null;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const copy = LANDING_COPY[locale];
  const laneCopy = copy[lane];
  const accent = LANE_COLOR[lane];

  return (
    <Box sx={{ position: "relative", bgcolor: "background.default" }}>
      {/* ── Chữ ký: một đường link, hai phía ── */}
      <Box
        component="section"
        sx={{ bgcolor: "background.body", borderBlock: "1px solid", borderColor: "divider" }}
      >
        <Box sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 }, py: { xs: 6, md: 10 } }}>
          <SectionHeading
            accent={accent}
            title={copy.shared.spineHeading}
            subtitle={copy.shared.spineSubheading}
          />
          <LinkSpine lane={lane} copy={copy} heroRail={heroRail} />
        </Box>
      </Box>

      {/* ── Các phòng trong nhà ── */}
      <Box
        component="section"
        sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 }, py: { xs: 6, md: 10 } }}
      >
        <SectionHeading
          accent={accent}
          title={laneCopy.roomsHeading}
          subtitle={laneCopy.roomsSubheading}
        />
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
            columnGap: 5,
            mt: 3,
          }}
        >
          {laneCopy.rooms.map((room) => (
            <Box
              key={room.title}
              sx={{
                py: 2.5,
                pl: 2.5,
                borderLeft: "2px solid",
                borderColor: `${accent}.200`,
                transition: "border-color 0.4s ease",
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  display: "block",
                  fontWeight: 700,
                  letterSpacing: "0.11em",
                  textTransform: "uppercase",
                  color: `${accent}.main`,
                  transition: "color 0.4s ease",
                }}
              >
                {room.tag}
              </Typography>
              <Typography variant="h5" sx={{ mt: 0.75, fontSize: "1.06rem" }}>
                {room.title}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                {room.body}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>

      {/* ── Hợp với lớp nào? — chỉ làn giáo viên (D-388) ──
          Câu hỏi "cái này có hợp với tôi không" chỉ người cân nhắc MỞ LỚP mới
          hỏi; học sinh không chọn nền tảng, họ đi theo link thầy cô gửi. */}
      {laneCopy.fits ? (
        <Box
          component="section"
          sx={{
            bgcolor: "background.paper",
            borderBlock: "1px solid",
            borderColor: "divider",
          }}
        >
          <Box sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 }, py: { xs: 6, md: 10 } }}>
            <SectionHeading
              accent={accent}
              title={laneCopy.fits.heading}
              subtitle={laneCopy.fits.subheading}
            />
            <AudienceFits lane={lane} fits={laneCopy.fits.items} note={laneCopy.fits.note} />
          </Box>
        </Box>
      ) : null}

      {/* ── Khoá học đang mở ── */}
      {featured.length > 0 ? (
        <Box
          component="section"
          sx={{ bgcolor: "background.body", borderBlock: "1px solid", borderColor: "divider" }}
        >
          <Box sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 }, py: { xs: 6, md: 10 } }}>
            <SectionHeading
              accent={accent}
              title={copy.shared.featuredHeading}
              subtitle={laneCopy.featuredSubheading}
            />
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
              {featured.map((course) => (
                <Box
                  key={course.slug}
                  component={Link}
                  href={`/courses/${course.slug}`}
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    minWidth: 0,
                    textDecoration: "none",
                    color: "inherit",
                    borderRadius: 1,
                    overflow: "hidden",
                    border: "1px solid",
                    borderColor: "divider",
                    bgcolor: "background.paper",
                    transition: "all 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
                    "&:hover": { transform: "translateY(-4px)", borderColor: `${accent}.main` },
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
                          bgcolor: `${accent}.50`,
                          display: "grid",
                          placeItems: "center",
                          color: `${accent}.200`,
                          transition: "background-color 0.4s ease, color 0.4s ease",
                        }}
                      >
                        <GraduationCapIcon size={48} />
                      </Box>
                    )}
                  </Box>
                  <Box sx={{ p: 2.5, flex: 1, display: "flex", flexDirection: "column" }}>
                    {course.categoryName ? (
                      <Typography
                        variant="caption"
                        sx={{ fontWeight: 700, mb: 0.5, color: `${accent}.main` }}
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
            <Box sx={{ mt: 4 }}>
              <Link href="/courses" style={{ textDecoration: "none" }}>
                <Button
                  variant="outlined"
                  color={accent}
                  endIcon={<ArrowIcon />}
                  sx={{ borderRadius: "10px" }}
                >
                  {copy.shared.featuredViewAll}
                </Button>
              </Link>
            </Box>
          </Box>
        </Box>
      ) : null}

      {/* ── Tiền: hai làn nói hai chuyện khác nhau ── */}
      <Box
        component="section"
        sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 }, py: { xs: 6, md: 10 } }}
      >
        <SectionHeading
          accent={accent}
          title={laneCopy.moneyHeading}
          subtitle={laneCopy.moneySubheading}
        />

        {lane === "teacher" ? (
          plans.length > 0 ? (
            <>
              <Box
                sx={{
                  display: "grid",
                  gap: 3,
                  mt: 3,
                  gridTemplateColumns: {
                    xs: "minmax(0, 1fr)",
                    md: `repeat(${Math.min(plans.length, 3)}, minmax(0, 1fr))`,
                  },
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
                        borderRadius: 1,
                        border: isTop ? "2px solid" : "1px solid",
                        borderColor: isTop ? "warning.main" : "divider",
                        bgcolor: "background.paper",
                        position: "relative",
                      }}
                    >
                      {plan.badge ? (
                        <ModernChip
                          size="small"
                          tone={isTop ? "ultra" : "neutral"}
                          label={plan.badge}
                          sx={{ position: "absolute", top: -12, left: 24 }}
                        />
                      ) : null}
                      <Typography variant="h5">{plan.name}</Typography>
                      <Typography variant="h3" component="p" sx={{ mt: 1, mb: 0.5 }}>
                        {plan.monthlyAmount != null && plan.monthlyAmount > 0
                          ? formatVnd(plan.monthlyAmount, locale)
                          : copy.shared.planFree}
                      </Typography>
                      {plan.monthlyAmount != null && plan.monthlyAmount > 0 ? (
                        <Typography variant="caption" color="text.secondary">
                          {copy.shared.planPerMonth}
                        </Typography>
                      ) : null}
                      {plan.seatCap != null ? (
                        <Typography
                          variant="body2"
                          sx={{
                            mt: 2,
                            pt: 1.75,
                            borderTop: "1px solid",
                            borderColor: "divider",
                            color: "text.secondary",
                          }}
                        >
                          <Box
                            component="strong"
                            sx={{ color: "text.primary", fontVariantNumeric: "tabular-nums" }}
                          >
                            {plan.seatCap}
                          </Box>{" "}
                          {copy.shared.planSeats}
                        </Typography>
                      ) : null}
                    </Box>
                  );
                })}
              </Box>
              <Box sx={{ mt: 3 }}>
                <Link href="/pricing" style={{ textDecoration: "none" }}>
                  <Button
                    variant="text"
                    color={accent}
                    endIcon={<ArrowIcon />}
                    sx={{ fontWeight: 700 }}
                  >
                    {copy.shared.planCompare}
                  </Button>
                </Link>
              </Box>
            </>
          ) : null
        ) : (
          <Box
            sx={{
              mt: 3,
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "auto 1fr" },
              alignItems: "center",
              gap: { xs: 2.5, md: 5 },
              p: { xs: 3, md: 5 },
              borderRadius: 1,
              border: "1px solid",
              borderColor: "secondary.200",
              bgcolor: "secondary.50",
            }}
          >
            <Typography
              aria-hidden
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 800,
                fontSize: "clamp(3rem, 9vw, 5rem)",
                lineHeight: 0.9,
                letterSpacing: "-0.04em",
                color: "secondary.main",
              }}
            >
              {copy.student.facts[0]?.value}
            </Typography>
            <Box sx={{ minWidth: 0 }}>
              {/* KHÔNG lặp lại tiêu đề dải ngay dưới chính nó — tấm này nói
                  tiếp: miễn phí ở đâu, và ghế của ai. */}
              <Typography variant="h5">{copy.shared.spineTruths[0].title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1, maxWidth: "56ch" }}>
                {copy.shared.spineTruths[1].body} {copy.shared.spineTruths[2].body}
              </Typography>
              <Box sx={{ mt: 2 }}>
                <Link href="/courses" style={{ textDecoration: "none" }}>
                  <Button
                    variant="text"
                    color={accent}
                    endIcon={<ArrowIcon />}
                    sx={{ fontWeight: 700 }}
                  >
                    {copy.shared.featuredViewAll}
                  </Button>
                </Link>
              </Box>
            </Box>
          </Box>
        )}
      </Box>

      {/* ── Lời mời cuối — đây mới là chỗ của mascot (spec §4) ──
          Mascot đứng trên NỀN SÁNG cạnh tấm thiệp, không đứng trong nó: quầng
          sáng và bóng đổ của `MascotFigure` được vẽ cho nền giấy lanh, đặt lên
          nền thông đậm là mất hết. */}
      <Box
        component="section"
        sx={{
          maxWidth: 1180,
          mx: "auto",
          px: { xs: 3, md: 6 },
          pb: { xs: 6, md: 10 },
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: { xs: 2, md: 4 },
        }}
      >
        <MascotFigure
          src={DEFAULT_CLIP}
          label="Ngoi Nha Nho mascot"
          sx={{
            width: { xs: "min(46vw, 170px)", md: 220 },
            height: { xs: 190, md: 240 },
            flexShrink: 0,
          }}
        />
        <Box
          sx={{
            flex: 1,
            minWidth: 260,
            borderRadius: 1,
            px: { xs: 3, md: 5 },
            py: { xs: 4, md: 5 },
            color: `${accent}.contrastText`,
            bgcolor: `${accent}.dark`,
            transition: "background-color 0.4s ease",
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h2" sx={{ fontSize: { xs: "1.6rem", md: "2.05rem" }, mb: 1.5 }}>
              {laneCopy.closingHeading}
            </Typography>
            <Typography variant="body1" sx={{ mb: 3, opacity: 0.9, maxWidth: "44ch" }}>
              {laneCopy.closingBody}
            </Typography>
            <ModernButton
              component={Link}
              href={lane === "teacher" ? AUTH.routes.signUp : "/courses"}
              withArrow
              sx={(theme) => {
                const p = (theme.vars || theme).palette;
                return {
                  background: p.background.paper,
                  color: p[accent].dark,
                  "&:hover": {
                    background: p.background.paper,
                    boxShadow: "0 6px 24px rgba(0,0,0,0.25)",
                  },
                };
              }}
            >
              {laneCopy.closingButton}
            </ModernButton>
          </Box>
        </Box>
      </Box>

      <SiteFooter accent={accent} />
    </Box>
  );
}
