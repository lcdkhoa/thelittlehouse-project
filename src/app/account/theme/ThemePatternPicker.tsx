"use client";

// ─── Ba nấc độ đậm hoa văn nền (D-364) ───────────────────────────────────────
// Hai trục khác nhau, cùng một khối: BỘ GIAO DIỆN quyết định HÌNH hoa văn, ba
// nấc này quyết định ĐỘ ĐẬM (D-360). Vì thế ô mẫu phải vẽ hoa văn của bộ ĐANG
// CHỌN — vẽ cứng hoa văn Nhà Nhỏ thì người dùng Bảng Xanh bấm "Rõ" và thấy sợi
// lanh, tức là ô mẫu nói dối.
//
// Opacity lấy từ `PATTERN_INTENSITY`, không chép 0/.55/1 vào đây: đó là cùng
// một con số mà `body::before` dùng thật (theme.ts:280), nên chép cứng là hai
// nguồn sự thật.

import { Box, Stack, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  PATTERN_INTENSITIES,
  PATTERN_INTENSITY,
  buildPagePattern,
  type PatternIntensity,
} from "@/styles/page-pattern";
import type { ThemeSkin } from "@/themes/types";

interface ThemePatternPickerProps {
  /** Skin đang có hiệu lực — nguồn của HÌNH hoa văn. */
  skin: ThemeSkin;
  value: PatternIntensity;
  onChange: (value: PatternIntensity) => void;
}

export default function ThemePatternPicker({ skin, value, onChange }: ThemePatternPickerProps) {
  const { t } = useTranslation();
  const pattern = buildPagePattern(skin.semantic.background.pattern, skin.ramps);

  return (
    <Box
      sx={{
        display: "grid",
        gap: 1.25,
        gridTemplateColumns: "repeat(auto-fill, minmax(148px, 1fr))",
      }}
    >
      {PATTERN_INTENSITIES.map((key) => {
        const selected = value === key;
        return (
          <Box
            key={key}
            component="button"
            type="button"
            onClick={() => onChange(key)}
            aria-pressed={selected}
            sx={{
              appearance: "none",
              font: "inherit",
              textAlign: "left",
              p: 0,
              cursor: "pointer",
              overflow: "hidden",
              bgcolor: "background.paper",
              border: "1.5px solid",
              borderColor: selected ? "primary.main" : "divider",
              borderRadius: 1,
              boxShadow: selected
                ? (theme) => `0 0 0 3px ${theme.palette.primary.light}55`
                : "none",
            }}
          >
            <Box
              aria-hidden
              sx={{ position: "relative", height: 62 }}
              style={{ backgroundColor: skin.ramps.neutral[50] }}
            >
              <Box
                data-testid={`pattern-swatch-${key}`}
                sx={{ position: "absolute", inset: 0 }}
                style={{
                  backgroundImage: pattern.image,
                  backgroundSize: pattern.size,
                  opacity: PATTERN_INTENSITY[key],
                }}
              />
            </Box>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, px: 1.25, py: 1 }}>
              <Typography component="span" sx={{ fontWeight: 700, fontSize: "0.8rem" }}>
                {t(`themes.pattern.${key}`)}
              </Typography>
              <Typography
                component="span"
                sx={{
                  ml: "auto",
                  fontFamily: "var(--font-mono)",
                  fontSize: 10,
                  color: "text.secondary",
                }}
              >
                {`${Math.round(Number(PATTERN_INTENSITY[key]) * 100)}%`}
              </Typography>
            </Stack>
          </Box>
        );
      })}
    </Box>
  );
}
