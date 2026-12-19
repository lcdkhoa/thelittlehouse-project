"use client";

// ─── Cột xem thử (D-364) ─────────────────────────────────────────────────────
// KHÔNG có cơ chế xem thử riêng, và đó là chủ ý: bấm một thẻ là `setThemePreset`
// chạy → `ThemeRegistry` dựng lại theme MUI cho TOÀN APP (ThemeRegistry:29-31),
// nên khối này đổi da cùng cả trang. Nó tồn tại để cho thấy skin trên những bề
// mặt người ta THẬT SỰ dùng — thẻ khoá học, nút, ô đáp án — chứ không phải chỉ
// trên trang cài đặt.
//
// Vì thế mọi màu ở đây đi qua `theme.palette.*` (ngược hẳn với `ThemeSkinCard`,
// nơi màu phải lấy từ ramp của bộ mà thẻ đại diện — spec §6.1).

import { Box, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import ModernTextField from "@/components/ModernTextField";
import { CheckIcon, EyeIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

interface ThemePreviewPanelProps {
  /** Tên bộ đang có hiệu lực, đã dịch. */
  skinName: string;
  /** "compact" = gallery sidebar (default); "large" = customize playground kit. */
  size?: "compact" | "large";
}

function LargePreviewKit({ skinName }: { skinName: string }) {
  const { t } = useTranslation();

  return (
    <Box
      data-testid="theme-preview-large"
      sx={{
        bgcolor: "var(--lh-card-bg, var(--lh-surface-card))",
        borderStyle: "solid",
        borderWidth: "var(--lh-card-border-w, 1px)",
        borderColor: "var(--lh-card-border-c, var(--lh-border-subtle))",
        boxShadow: "var(--lh-card-shadow, none)",
        borderRadius: "var(--lh-radius-lg)",
        overflow: "hidden",
      }}
    >
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          gap: 1,
          px: 2,
          py: 1.25,
          borderBottom: "1px solid",
          borderColor: "divider",
          color: "text.secondary",
          fontFamily: "var(--font-mono)",
          fontSize: "var(--lh-text-2xs)",
          letterSpacing: "0.1em",
          textTransform: "uppercase",
        }}
      >
        <EyeIcon size={14} />
        <span>{t("themes.page.preview.title")}</span>
        <Box component="span" sx={{ ml: "auto", textTransform: "none", letterSpacing: 0 }}>
          {t("themes.page.preview.inUse")}: <strong>{skinName}</strong>
        </Box>
      </Stack>

      <Stack spacing={2.5} sx={{ p: 2.5 }}>
        {/* Buttons & chips */}
        <Stack direction="row" sx={{ gap: 1.25, flexWrap: "wrap", alignItems: "center" }}>
          <ModernButton buttonVariant="primary">{t("themes.page.preview.cta")}</ModernButton>
          <ModernButton buttonVariant="secondary">
            {t("themes.page.preview.secondary")}
          </ModernButton>
          <ModernButton buttonVariant="ghost">
            {t("themes.customize.preview.ghostBtn")}
          </ModernButton>
          <ModernChip tone="brand" label={t("themes.page.preview.courseTag")} />
          <ModernChip tone="info" label={t("themes.customize.preview.levelChip")} />
        </Stack>

        {/* Option rows + labelled input & alert */}
        <Box
          sx={{
            display: "grid",
            gap: 2,
            gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
            alignItems: "start",
          }}
        >
          <Stack spacing={1}>
            <Stack
              direction="row"
              sx={{
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 1,
                borderRadius: "var(--lh-radius-sm)",
                border: "1.5px solid",
                borderColor: "success.main",
                bgcolor: (theme) =>
                  `rgba(${(theme.vars || theme).palette.success.mainChannel} / 0.1)`,
                fontSize: "var(--lh-text-sm)",
              }}
            >
              <Box
                sx={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  bgcolor: "success.main",
                  color: "success.contrastText",
                  flexShrink: 0,
                }}
              >
                <CheckIcon size={11} />
              </Box>
              {t("themes.page.preview.correct")}
            </Stack>

            <Stack
              direction="row"
              sx={{
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 1,
                borderRadius: "var(--lh-radius-sm)",
                border: "1.5px solid",
                borderColor: "primary.main",
                bgcolor: "action.selected",
                fontSize: "var(--lh-text-sm)",
              }}
            >
              <Box
                sx={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  bgcolor: "primary.main",
                  flexShrink: 0,
                }}
              />
              {t("themes.page.preview.chosen")}
            </Stack>

            <Stack
              direction="row"
              sx={{
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 1,
                borderRadius: "var(--lh-radius-sm)",
                border: "1px solid",
                borderColor: "divider",
                bgcolor: "background.paper",
                fontSize: "var(--lh-text-sm)",
              }}
            >
              <Box
                sx={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  border: "1.5px solid",
                  borderColor: "divider",
                  flexShrink: 0,
                }}
              />
              {t("themes.customize.preview.otherOption")}
            </Stack>
          </Stack>

          <Stack spacing={1.5}>
            <ModernTextField
              id="customize-preview-input"
              label={t("themes.customize.preview.inputLabel")}
              placeholder={t("themes.customize.preview.inputPlaceholder")}
              size="small"
            />
            <ModernAlert severity="info">{t("themes.page.preview.alert")}</ModernAlert>
          </Stack>
        </Box>

        {/* Course card via ModernPanel (shows surface / border / shadow / density / h3 scale) */}
        <ModernPanel>
          <Box
            sx={{
              height: 72,
              borderRadius: "var(--lh-radius-sm)",
              mb: 1.5,
              background: (theme) =>
                `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`,
            }}
          />
          <Typography variant="h3" component="h3" sx={{ mb: 0.5 }}>
            {t("themes.page.preview.courseTitle")}
          </Typography>
          <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
            {t("themes.page.preview.courseMeta")}
          </Typography>
          <Box
            sx={{
              height: 6,
              borderRadius: "var(--lh-radius-pill)",
              bgcolor: "background.body",
              overflow: "hidden",
            }}
          >
            <Box
              sx={{
                height: "100%",
                width: "64%",
                borderRadius: "var(--lh-radius-pill)",
                bgcolor: "primary.main",
              }}
            />
          </Box>
        </ModernPanel>
      </Stack>
    </Box>
  );
}

export default function ThemePreviewPanel({ skinName, size = "compact" }: ThemePreviewPanelProps) {
  const { t } = useTranslation();

  if (size === "large") {
    return <LargePreviewKit skinName={skinName} />;
  }

  return (
    <Box
      data-testid="theme-preview-compact"
      sx={{
        position: { md: "sticky" },
        top: 16,
        bgcolor: "var(--lh-card-bg, var(--lh-surface-card))",
        borderStyle: "solid",
        borderWidth: "var(--lh-card-border-w, 1px)",
        borderColor: "var(--lh-card-border-c, var(--lh-border-subtle))",
        boxShadow: "var(--lh-card-shadow, none)",
        borderRadius: "var(--lh-radius-lg)",
        overflow: "hidden",
      }}
    >
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          gap: 1,
          px: 1.5,
          py: 1,
          borderBottom: "1px solid",
          borderColor: "divider",
          color: "text.secondary",
          fontFamily: "var(--font-mono)",
          fontSize: 10,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
        }}
      >
        <EyeIcon size={13} />
        {t("themes.page.preview.title")}
      </Stack>

      <Box sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1.75 }}>
        <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, flexWrap: "wrap" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {t("themes.page.preview.inUse")}
          </Typography>
          <Typography
            component="span"
            sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: "0.95rem" }}
          >
            {skinName}
          </Typography>
        </Stack>

        {/* Thẻ khoá học rút gọn — ảnh bìa, tên, tiến độ. */}
        <Box
          sx={{
            borderStyle: "solid",
            borderWidth: "var(--lh-card-border-w, 1px)",
            borderColor: "var(--lh-card-border-c, var(--lh-border-subtle))",
            boxShadow: "var(--lh-card-shadow, none)",
            bgcolor: "var(--lh-card-bg, var(--lh-surface-card))",
            borderRadius: "var(--lh-radius-md)",
            overflow: "hidden",
          }}
        >
          <Box
            sx={{
              position: "relative",
              height: 52,
              background: (theme) =>
                `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`,
            }}
          >
            <Box
              component="span"
              sx={{
                position: "absolute",
                left: 8,
                top: 8,
                fontFamily: "var(--font-mono)",
                fontSize: 8.5,
                fontWeight: 700,
                letterSpacing: "0.06em",
                px: 0.75,
                py: 0.25,
                borderRadius: 999,
                bgcolor: "background.paper",
                color: "primary.dark",
              }}
            >
              {t("themes.page.preview.courseTag")}
            </Box>
          </Box>
          <Box sx={{ px: 1.25, pt: 1, pb: 1.25 }}>
            <Typography
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: "0.82rem",
                lineHeight: 1.3,
              }}
            >
              {t("themes.page.preview.courseTitle")}
            </Typography>
            <Typography sx={{ fontSize: "0.68rem", color: "text.secondary", mt: 0.25 }}>
              {t("themes.page.preview.courseMeta")}
            </Typography>
            <Box
              sx={{
                height: 5,
                borderRadius: 999,
                bgcolor: "background.body",
                mt: 1,
                overflow: "hidden",
              }}
            >
              <Box
                sx={{ height: "100%", width: "64%", borderRadius: 999, bgcolor: "primary.main" }}
              />
            </Box>
          </Box>
        </Box>

        <Stack direction="row" sx={{ gap: 1 }}>
          <ModernButton size="small" sx={{ flex: 1, minWidth: 0 }}>
            {t("themes.page.preview.cta")}
          </ModernButton>
          <ModernButton buttonVariant="secondary" size="small" sx={{ flex: 1, minWidth: 0 }}>
            {t("themes.page.preview.secondary")}
          </ModernButton>
        </Stack>

        {/* Hai ô đáp án: đúng (success) và đã chọn (primary) — hai màu khác nhau
            trong mọi bộ, nên đây là chỗ lộ ra nhanh nhất nếu một bộ bị đụng màu. */}
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            gap: 1,
            px: 1.25,
            py: 0.75,
            borderRadius: 1,
            border: "1.5px solid",
            borderColor: "success.main",
            bgcolor: (theme) => `rgba(${(theme.vars || theme).palette.success.mainChannel} / 0.1)`,
            fontSize: "0.74rem",
          }}
        >
          <Box
            sx={{
              width: 16,
              height: 16,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              bgcolor: "success.main",
              color: "success.contrastText",
              flexShrink: 0,
            }}
          >
            <CheckIcon size={10} />
          </Box>
          {t("themes.page.preview.correct")}
        </Stack>

        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            gap: 1,
            px: 1.25,
            py: 0.75,
            borderRadius: 1,
            border: "1.5px solid",
            borderColor: "primary.main",
            bgcolor: "action.selected",
            fontSize: "0.74rem",
          }}
        >
          <Box
            sx={{
              width: 16,
              height: 16,
              borderRadius: "50%",
              bgcolor: "primary.main",
              flexShrink: 0,
            }}
          />
          {t("themes.page.preview.chosen")}
        </Stack>

        <ModernAlert severity="info" sx={{ fontSize: "0.72rem" }}>
          {t("themes.page.preview.alert")}
        </ModernAlert>

        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            gap: 0.75,
            color: "success.main",
            fontSize: "0.7rem",
            fontWeight: 600,
          }}
        >
          <CheckIcon size={12} />
          {t("themes.page.preview.saved")}
        </Stack>
      </Box>
    </Box>
  );
}
