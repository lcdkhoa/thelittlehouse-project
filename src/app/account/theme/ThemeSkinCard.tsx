"use client";

// ─── Một thẻ chọn bộ giao diện (D-364) ───────────────────────────────────────
// ⚠ Thẻ này KHÔNG được đọc `useTheme()` cho phần ảnh thu nhỏ. Theme MUI hiện
// hành là bộ NGƯỜI DÙNG ĐANG DÙNG; thẻ phải vẽ bộ mà CHÍNH NÓ đại diện. Lấy
// nhầm thì cả 6 thẻ trông y hệt nhau và trang mất sạch lý do tồn tại
// (spec §6.1). Vì thế mọi màu của ảnh thu nhỏ đi qua `style` nội tuyến lấy từ
// `skin.ramps`, không qua `sx`/`palette`.
//
// Khung thẻ (viền, nền giấy, chữ) thì NGƯỢC LẠI — nó thuộc về trang nên vẫn
// dùng `sx` + palette như mọi thẻ khác trong app.

import { Box, Stack, Typography } from "@mui/material";
import { useBrand } from "@/brands/BrandContext";
import { CheckIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { buildPagePattern } from "@/styles/page-pattern";
import { THEMES } from "@/themes/registry";
import type { ThemeId, ThemeSkin } from "@/themes/types";
import { THEME_LEVEL, displayFontName } from "./theme-catalog";

interface ThemeSkinCardProps {
  /** `null` = "Mặc định hệ thống" — skin do thương hiệu host quyết định. */
  id: ThemeId | null;
  selected: boolean;
  onSelect: () => void;
}

/** Ảnh thu nhỏ: một trang thật rút gọn — nền + hoa văn + thẻ giấy + nút chính. */
function SkinThumbnail({ skin }: { skin: ThemeSkin }) {
  const { ramps, semantic } = skin;
  const pattern = buildPagePattern(semantic.background.pattern, ramps);

  return (
    <Box
      sx={{
        position: "relative",
        height: 92,
        overflow: "hidden",
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Box
        data-testid="skin-thumb-bg"
        sx={{ position: "absolute", inset: 0 }}
        style={{ backgroundColor: ramps.neutral[50] }}
      />
      <Box
        data-testid="skin-thumb-pattern"
        aria-hidden
        sx={{ position: "absolute", inset: 0 }}
        style={{ backgroundImage: pattern.image, backgroundSize: pattern.size }}
      />
      {/* Dải header của trang thu nhỏ + ba chấm màu nhận diện của bộ. */}
      <Box
        sx={{
          position: "absolute",
          insetInline: 0,
          top: 0,
          height: 14,
          display: "flex",
          alignItems: "center",
          gap: 0.4,
          px: 0.8,
        }}
        style={{
          backgroundColor: ramps.neutral[0],
          borderBottom: `1px solid ${ramps.neutral[200]}`,
        }}
      >
        {[semantic.primary.main, semantic.secondary.main, ramps.premium[500]].map((c) => (
          <Box
            key={c}
            sx={{ width: 4, height: 4, borderRadius: "50%" }}
            style={{ backgroundColor: c }}
          />
        ))}
      </Box>
      {/* Thẻ giấy: hai dòng chữ giả + nút chính. */}
      <Box
        sx={{
          position: "absolute",
          insetInline: 10,
          top: 24,
          bottom: 10,
          borderRadius: 1,
          p: 1,
          display: "flex",
          flexDirection: "column",
          gap: 0.6,
        }}
        style={{
          backgroundColor: ramps.neutral[0],
          border: `1px solid ${ramps.neutral[200]}`,
          boxShadow: `0 4px 12px -8px rgba(${skin.shadowRgbLight},0.55)`,
        }}
      >
        <Box
          sx={{ height: 4, width: "66%", borderRadius: 1, opacity: 0.85 }}
          style={{ backgroundColor: semantic.text.primary }}
        />
        <Box
          sx={{ height: 4, width: "88%", borderRadius: 1, opacity: 0.45 }}
          style={{ backgroundColor: semantic.text.secondary }}
        />
        <Box
          sx={{ height: 4, width: "74%", borderRadius: 1, opacity: 0.45 }}
          style={{ backgroundColor: semantic.text.secondary }}
        />
        <Box
          data-testid="skin-thumb-cta"
          sx={{ mt: "auto", height: 11, width: 44, borderRadius: 999 }}
          style={{ backgroundColor: ramps.primary[600] }}
        />
      </Box>
    </Box>
  );
}

export default function ThemeSkinCard({ id, selected, onSelect }: ThemeSkinCardProps) {
  const { t } = useTranslation();
  const brand = useBrand();

  // "Mặc định hệ thống" không phải một bộ: skin thật của nó là của host. Vẽ nó
  // bằng skin host để thẻ nói đúng cái người dùng sẽ thấy khi bỏ lựa chọn.
  const skin: ThemeSkin = id === null ? brand : THEMES[id].skin;
  const name = id === null ? t("themes.default") : t(THEMES[id].nameKey);
  const about = id === null ? t("themes.page.defaultAbout") : t(`themes.page.about.${id}`);
  const tag = id === null ? t("themes.page.defaultTag") : t(`themes.page.tags.${THEME_LEVEL[id]}`);

  const swatches = [
    skin.semantic.primary.main,
    skin.semantic.secondary.main,
    skin.ramps.premium[500],
    skin.ramps.neutral[50],
  ];

  return (
    <Box
      component="button"
      type="button"
      data-testid="theme-card"
      onClick={onSelect}
      aria-pressed={selected}
      sx={{
        width: "296px",
        appearance: "none",
        font: "inherit",
        textAlign: "left",
        p: 0,
        cursor: "pointer",
        overflow: "hidden",
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: selected ? "primary.main" : "divider",
        borderRadius: 1,
        boxShadow: selected ? (theme) => `0 0 0 3px ${theme.palette.primary.light}55` : "none",
        transition: (theme) =>
          theme.transitions.create(["transform", "border-color", "box-shadow"], {
            duration: theme.transitions.duration.shorter,
          }),
        "&:hover": { transform: "translateY(-3px)" },
        "@media (prefers-reduced-motion: reduce)": { "&:hover": { transform: "none" } },
      }}
    >
      <SkinThumbnail skin={skin} />

      <Box sx={{ p: 1.5, display: "flex", flexDirection: "column", gap: 0.75 }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <Typography
            component="span"
            data-testid="theme-card-name"
            sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: "0.95rem" }}
          >
            {name}
          </Typography>
          <Box
            sx={{
              ml: "auto",
              flexShrink: 0,
              width: 20,
              height: 20,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              border: "1.5px solid",
              borderColor: selected ? "primary.main" : "divider",
              bgcolor: selected ? "primary.main" : "transparent",
              color: "primary.contrastText",
            }}
          >
            {selected ? <CheckIcon size={12} /> : null}
          </Box>
        </Stack>

        <Box data-testid="theme-card-font" sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
          <Box
            component="span"
            aria-hidden
            sx={{
              fontFamily: skin.fonts.display,
              fontWeight: 700,
              fontSize: "var(--lh-text-lg)",
            }}
          >
            Aa
          </Box>
          <Box component="span" sx={{ color: "text.secondary", fontSize: "var(--lh-text-xs)" }}>
            {displayFontName(skin.fonts.display)}
          </Box>
        </Box>

        <Typography
          component="span"
          variant="body2"
          sx={{ color: "text.secondary", fontSize: "0.76rem", lineHeight: 1.45 }}
        >
          {about}
        </Typography>

        <Stack direction="row" sx={{ alignItems: "center", gap: 1, mt: 0.25 }}>
          <Box
            component="span"
            sx={{
              fontFamily: "var(--font-mono)",
              fontSize: 9.5,
              letterSpacing: "0.07em",
              textTransform: "uppercase",
              color: "primary.main",
              bgcolor: "action.hover",
              border: "1px solid",
              borderColor: "divider",
              px: 0.9,
              py: 0.25,
              borderRadius: 999,
              whiteSpace: "nowrap",
            }}
          >
            {tag}
          </Box>
          <Stack direction="row" sx={{ gap: 0.4, ml: "auto", flexShrink: 0 }}>
            {swatches.map((c) => (
              <Box
                key={c}
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: "calc(var(--lh-radius-xs) / 2)",
                  border: "1px solid rgba(0,0,0,0.1)",
                }}
                style={{ backgroundColor: c }}
              />
            ))}
          </Stack>
        </Stack>
      </Box>
    </Box>
  );
}
