// ─── Landing — the signed-out root page ──────────────────────────────────────
// Chỉ khách chưa đăng nhập tới được đây: `app/page.tsx` redirect người đã đăng
// nhập về `/courses`. Vì vậy KHÔNG có nhánh "Học tiếp chỗ dở".
//
// D-387 — MỘT NGÔI NHÀ, HAI CÁNH CỬA. Trang cũ chỉ nói với giáo viên; học sinh
// tới đây không thấy gì về mình. Trang giờ giữ nguyên một sản phẩm và cho khách
// chọn phía để nhìn bằng công tắc trên đầu trang. Mặc định là `teacher` vì đó là
// người TRẢ TIỀN; học sinh phần lớn tới thẳng `/courses/[slug]` từ link thầy cô
// gửi, ít khi qua trang này — cửa của họ vẫn phải có, nhưng không cần mở sẵn.
//
// Công tắc đổi màu nhấn của cả trang (thông ↔ son, cả hai đã có trong bộ màu
// thương hiệu) và đổi HẲN nội dung ở ba chỗ: thẻ bằng chứng ở hero, danh sách
// tính năng, dải tiền.
//
// Nền trời theo giờ (`WeatherScene`) đã rời hero: hero mở bằng sản phẩm chứ
// không bằng trang trí. Component đó vẫn còn, `GuestGate` đang dùng.
"use client";

import { Box, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { AUTH } from "@/configs/constants";
import { useLocale } from "@/contexts/LocaleContext";
import type { LandingStats } from "@/lib/landing-stats";
import GradebookProofCard from "./GradebookProofCard";
import HeroChapterRail from "./HeroChapterRail";
import LaneSwitch from "./LaneSwitch";
import MarketingSections, {
  type LandingFeaturedCourse,
  type LandingPlan,
} from "./MarketingSections";
import { factValue, LANDING_COPY, LANE_COLOR, type LandingLane } from "./content";

/** Số nền khi trang được render mà không có dữ liệu (test, storybook, DB hỏng). */
const STATS_WHEN_UNKNOWN: LandingStats = { subjectCount: 20, levelCount: 6, freeStudentCap: 15 };

export default function Landing({
  lane: initialLane = "teacher",
  viewerRole: _viewerRole = null,
  featured = [],
  plans = [],
  stats = STATS_WHEN_UNKNOWN,
}: {
  lane?: LandingLane;
  viewerRole?: string | null;
  featured?: LandingFeaturedCourse[];
  plans?: LandingPlan[];
  stats?: LandingStats;
}) {
  const { locale } = useLocale();
  const copy = LANDING_COPY[locale];
  const [lane, setLane] = useState<LandingLane>(initialLane);
  const laneCopy = copy[lane];
  const accent = LANE_COLOR[lane];

  return (
    <Box sx={{ position: "relative", color: "text.primary", bgcolor: "background.default" }}>
      {/* Mái nhà — sợi chỉ màu của làn đang chọn, chạy hết mép trên trang. */}
      <Box
        sx={{
          height: 4,
          bgcolor: `${accent}.main`,
          transition: "background-color 0.4s ease",
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        }}
      />

      {/* ── Top bar ── Landing không có Header toàn cục nên tự dựng. ── */}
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
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, mr: "auto" }}>
          <Image
            src="/icon.ico"
            alt="Ngoi Nha Nho"
            width={44}
            height={44}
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

        <LaneSwitch lane={lane} onChange={setLane} copy={copy} />
        {/* KHÔNG `frosted` (D-388): pill mờ đó sinh ra để cụm nút đọc được khi
            trôi trên nền trời của hero cũ. Hero mới không còn nền đó, mà ở đây
            cụm chỉ còn hai món — viền của pill lồng vào viền của chính nút
            ngôn ngữ thành hai khung. `GuestGate` vẫn giữ `frosted` vì trang đó
            vẫn có nền trời.
            `account` bật lại: thầy cô đã có tài khoản quay lại trang chủ trước
            đó KHÔNG có chỗ nào để đăng nhập — nút chính của hero đi thẳng tới
            đăng ký. */}
        <UtilityControls notifications={false} sx={{ gap: 1.25 }} />
      </Box>

      {/* ── Hero: lời mời bên trái, bằng chứng bên phải ── */}
      <Box
        component="main"
        sx={{
          width: "100%",
          maxWidth: 1180,
          mx: "auto",
          px: { xs: 3, md: 6 },
          pt: { xs: 4, md: 6 },
          pb: { xs: 6, md: 9 },
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1.02fr) minmax(0, 0.98fr)" },
          alignItems: "center",
          gap: { xs: 4, md: 7 },
        }}
      >
        <Box sx={{ minWidth: 0, maxWidth: 560 }}>
          <Typography
            sx={{
              color: `${accent}.main`,
              fontWeight: 700,
              fontSize: "0.8rem",
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              transition: "color 0.4s ease",
            }}
          >
            {laneCopy.eyebrow}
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
              textWrap: "balance",
            }}
          >
            {laneCopy.headline}{" "}
            <Box
              component="em"
              sx={{ fontStyle: "normal", color: `${accent}.main`, transition: "color 0.4s ease" }}
            >
              {laneCopy.headlineEmphasis}
            </Box>
          </Typography>

          <Typography sx={{ mt: 2.5, color: "text.secondary", maxWidth: "48ch" }}>
            {laneCopy.subline}
          </Typography>

          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mt: 3.5 }}>
            <ModernButton
              component={Link}
              href={lane === "teacher" ? AUTH.routes.signUp : "/courses"}
              size="large"
              withArrow
              buttonVariant={lane === "teacher" ? "primary" : "son"}
              sx={{ px: 3.5, py: 1.3 }}
            >
              {laneCopy.ctaPrimary}
            </ModernButton>
            <ModernButton
              component={Link}
              href={lane === "teacher" ? "/courses" : AUTH.routes.signUp}
              size="large"
              buttonVariant="secondary"
              sx={{ px: 3.5, py: 1.3 }}
            >
              {laneCopy.ctaSecondary}
            </ModernButton>
          </Box>

          {/* Ba con số. Làn giáo viên lấy giá trị từ DB (`landing-stats.ts`);
              làn học sinh là ba hằng số của chính chính sách giá (0đ/1/2). Lưới
              ba cột chứ không phải flex-wrap: nhãn tiếng Việt dài nên wrap sẽ
              xuống 2+1 và để lại một khoảng chết ngay giữa hero (đo tận mắt). */}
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
            {laneCopy.facts.map((fact) => (
              <Box key={fact.label}>
                <Typography
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 800,
                    fontSize: "1.75rem",
                    lineHeight: 1,
                    color: `${accent}.main`,
                    fontVariantNumeric: "tabular-nums",
                    transition: "color 0.4s ease",
                  }}
                >
                  {factValue(fact, stats)}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ mt: 0.75, color: "text.secondary", lineHeight: 1.35 }}
                >
                  {fact.label}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>

        <Box
          sx={{
            minWidth: 0,
            display: "flex",
            justifyContent: { xs: "flex-start", md: "flex-end" },
          }}
        >
          {lane === "teacher" ? (
            <GradebookProofCard copy={copy} seatCap={stats.freeStudentCap} />
          ) : (
            <HeroChapterRail
              data={null}
              chapterLabel={copy.shared.chapter}
              lessonsLabel={copy.shared.lessons}
              footNote={copy.student.proofFoot}
            />
          )}
        </Box>
      </Box>

      {/* ── Chữ ký + các dải marketing ── */}
      <MarketingSections lane={lane} featured={featured} plans={plans} heroRail={null} />
    </Box>
  );
}
