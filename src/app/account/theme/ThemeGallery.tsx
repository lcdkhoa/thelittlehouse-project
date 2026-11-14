"use client";

// ─── Ruột trang /account/theme (D-364) ───────────────────────────────────────
// Thay 9 dòng radio trong menu tài khoản (HeaderAuth cũ, dòng 256-321) bằng một
// trang xem được: mỗi bộ là một ảnh trang thu nhỏ dựng bằng chính token của nó.
//
// Lưu NGAY khi bấm — cập nhật lạc quan rồi lăn ngược khi hỏng — giữ đúng ngữ
// nghĩa menu cũ đang có, để người quen thao tác cũ không phải học lại (spec §3C).

import { Box, Stack } from "@mui/material";
import { useRef, useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import { PaletteIcon, SparkleIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import type { PatternIntensity } from "@/styles/page-pattern";
import { THEMES, THEME_IDS, getThemeSkin, isThemeId, resolveSkinId } from "@/themes/registry";
import { useThemePreference } from "@/themes/ThemePreferenceContext";
import type { ThemeId } from "@/themes/types";
import ThemePatternPicker from "./ThemePatternPicker";
import ThemePreviewPanel from "./ThemePreviewPanel";
import ThemeSkinCard from "./ThemeSkinCard";
import { LEVEL_FILTERS, matchesLevel, type LevelFilter } from "./theme-catalog";

const THEME_ENDPOINT = "/api/account/theme";

/** Tiêu đề nhỏ cho một khối, kèm biểu tượng. */
function GroupTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Stack
      direction="row"
      component="h2"
      sx={{
        alignItems: "center",
        gap: 1,
        m: 0,
        mb: 1.5,
        fontFamily: "var(--font-mono)",
        fontSize: "var(--lh-text-2xs)",
        fontWeight: 700,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: "text.secondary",
      }}
    >
      {icon}
      {children}
    </Stack>
  );
}

export default function ThemeGallery() {
  const { t } = useTranslation();
  const brand = useBrand();
  const snackbar = useSnackbar();
  const { themePreset, setThemePreset, patternIntensity, setPatternIntensity } =
    useThemePreference();
  const [filter, setFilter] = useState<LevelFilter>("all");

  // Skin ĐANG CÓ HIỆU LỰC — nguồn của hình hoa văn cho ba ô mẫu. `null` (chưa
  // chọn) rơi về skin của thương hiệu host, đúng như ThemeRegistry giải.
  const activeSkinId = resolveSkinId({ themePreset, hostBrandId: brand.id });
  const activeSkin = getThemeSkin(activeSkinId);
  const activeName = isThemeId(themePreset) ? t(THEMES[themePreset].nameKey) : t("themes.default");
  const patternName = t(`themes.page.patternNames.${activeSkin.semantic.background.pattern}`);

  // ── Lăn ngược an toàn khi bấm nhanh ────────────────────────────────────────
  // Menu cũ ĐÓNG LẠI sau mỗi lần chọn, nên hai lần chọn liên tiếp gần như không
  // xảy ra. Trên trang này thẻ vẫn nằm đó, bấm liên tục là chuyện thường — và
  // cách lăn ngược cũ (nhớ `prev` trong closure) khi đó sai:
  //
  //   bấm A → bấm B → B lưu xong → A lỗi → lăn ngược về giá trị TRƯỚC A,
  //   xoá mất B mà máy chủ đã ghi.
  //
  // Hai ref chữa đúng chỗ đó: `seq` để chỉ lần bấm MỚI NHẤT mới được lăn ngược,
  // và `confirmed` để lăn về giá trị máy chủ THẬT SỰ đã nhận, không phải một
  // giá trị lạc quan trước đó cũng chưa từng được ghi.
  const themeSeq = useRef(0);
  const confirmedTheme = useRef<ThemeId | null>(isThemeId(themePreset) ? themePreset : null);
  const patternSeq = useRef(0);
  const confirmedPattern = useRef<PatternIntensity>(patternIntensity);

  // Chỉ gửi khoá THỰC SỰ đổi: route ghi từng khoá độc lập (route.ts:21-23), gửi
  // kèm khoá kia sẽ biến một thao tác thành hai lần ghi.
  const chooseTheme = async (id: ThemeId | null) => {
    const seq = ++themeSeq.current;
    setThemePreset(id); // lạc quan
    try {
      const res = await fetch(THEME_ENDPOINT, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ themePreset: id }),
      });
      if (!res.ok) throw new Error("failed");
      if (themeSeq.current === seq) confirmedTheme.current = id;
    } catch {
      if (themeSeq.current !== seq) return; // đã có lần bấm mới hơn — kệ lần này
      setThemePreset(confirmedTheme.current); // lăn về giá trị máy chủ đang giữ
      snackbar.error(t("errors.generic"));
    }
  };

  const choosePattern = async (value: PatternIntensity) => {
    const seq = ++patternSeq.current;
    setPatternIntensity(value); // lạc quan
    try {
      const res = await fetch(THEME_ENDPOINT, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patternIntensity: value }),
      });
      if (!res.ok) throw new Error("failed");
      if (patternSeq.current === seq) confirmedPattern.current = value;
    } catch {
      if (patternSeq.current !== seq) return;
      setPatternIntensity(confirmedPattern.current);
      snackbar.error(t("errors.generic"));
    }
  };

  const visibleIds = THEME_IDS.filter((id) => matchesLevel(id, filter));

  return (
    <Box>
      <GroupTitle icon={<PaletteIcon size={14} />}>{t("themes.page.skins")}</GroupTitle>

      <Stack
        direction="row"
        role="group"
        aria-label={t("themes.page.filterLabel")}
        sx={{ gap: 0.75, flexWrap: "wrap", mb: 2 }}
      >
        {LEVEL_FILTERS.map((key) => {
          const on = filter === key;
          return (
            <Box
              key={key}
              component="button"
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={on}
              sx={{
                appearance: "none",
                font: "inherit",
                cursor: "pointer",
                fontSize: "0.78rem",
                fontWeight: 600,
                px: 1.5,
                py: 0.6,
                borderRadius: 999,
                border: "1px solid",
                borderColor: on ? "primary.main" : "divider",
                bgcolor: on ? "primary.main" : "background.paper",
                color: on ? "primary.contrastText" : "text.secondary",
                "&:hover": { color: on ? "primary.contrastText" : "text.primary" },
              }}
            >
              {t(`themes.page.levels.${key}`)}
            </Box>
          );
        })}
      </Stack>

      <Box
        sx={{
          display: "grid",
          gap: { xs: 3, md: 4 },
          gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) 264px" },
          // ⚠ `alignItems: "start"` là thứ làm cột xem thử dính được. Mặc định của
          // grid là `stretch`: ô con cao bằng cả hàng, hết chỗ để trượt, và
          // `position: sticky` im lặng không làm gì. Đổi sang `stretch`/bỏ dòng
          // này là hỏng mà không có lỗi nào báo.
          alignItems: "start",
        }}
      >
        <Box>
          <Box
            sx={{
              display: "grid",
              gap: 1.5,
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
            }}
          >
            {/* "Mặc định hệ thống" luôn đứng đầu và không bao giờ bị lọc mất —
                nếu không, người đã lọc sẽ mất đường quay về mặc định. */}
            <ThemeSkinCard
              id={null}
              selected={!isThemeId(themePreset)}
              onSelect={() => chooseTheme(null)}
            />
            {visibleIds.map((id) => (
              <ThemeSkinCard
                key={id}
                id={id}
                selected={themePreset === id}
                onSelect={() => chooseTheme(id)}
              />
            ))}
          </Box>

          <Box sx={{ mt: 4 }}>
            <GroupTitle icon={<SparkleIcon size={14} />}>
              <Box component="span">{t("themes.pattern.label")}</Box>
              <Box
                component="span"
                sx={{ textTransform: "none", letterSpacing: 0, color: "text.disabled" }}
              >
                · {patternName}
              </Box>
            </GroupTitle>
            <ThemePatternPicker
              skin={activeSkin}
              value={patternIntensity}
              onChange={choosePattern}
            />
          </Box>
        </Box>

        <ThemePreviewPanel skinName={activeName} />
      </Box>
    </Box>
  );
}
