"use client";

import {
  CheckCircle,
  ExpandMore,
  FileDownload as FileDownloadIcon,
  ForumOutlined,
  MenuBookOutlined,
  PlayCircleOutlined,
  QuizOutlined,
} from "@mui/icons-material";
import {
  Box,
  Button,
  CircularProgress,
  Divider,
  LinearProgress,
  Popover,
  Stack,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

const TYPE_ICON: Record<string, typeof MenuBookOutlined> = {
  READING: MenuBookOutlined,
  VIDEO: PlayCircleOutlined,
  QUIZ: QuizOutlined,
  DISCUSSION: ForumOutlined,
};

type TypeProgress = { type: string; total: number; completed: number };
type TFn = (key: string, params?: Record<string, string | number>) => string;

function labelForType(type: string, t: TFn): string {
  switch (type) {
    case "VIDEO":
      return t("courses.player.type.video");
    case "QUIZ":
      return t("courses.player.type.quiz");
    case "DISCUSSION":
      return t("courses.player.type.discussion");
    default:
      return t("courses.player.type.reading");
  }
}

/**
 * Centered course-progress pill (Coursera-style). Click to expand a popover that
 * breaks completion down by lesson type (e.g. 1/3 videos, 2/2 readings).
 */
export default function PlayerProgressBar({
  completed,
  total,
  byType,
  courseId,
  preview,
}: {
  completed: number;
  total: number;
  byType: TypeProgress[];
  courseId?: string;
  preview?: boolean;
}) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [downloading, setDownloading] = useState(false);
  const open = Boolean(anchor);
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

  async function handleDownload() {
    if (!courseId) return;
    setDownloading(true);
    try {
      const res = await fetch(`/api/account/certs/${courseId}`);
      const json = await res.json();
      if (json.data?.url) {
        window.open(json.data.url, "_blank", "noopener,noreferrer");
      }
    } catch {
      // Silent
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      {/* The clickable pill (the top bar that hosts it lives in PlayerShell). */}
      <Box
        role="button"
        aria-expanded={open}
        onClick={(e) => setAnchor(open ? null : e.currentTarget)}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: { xs: 1, md: 1.5 },
          width: "100%",
          px: { xs: 1.5, md: 2 },
          py: 0.75,
          borderRadius: 999,
          border: "1px solid",
          borderColor: open ? "primary.main" : "divider",
          bgcolor: "background.paper",
          cursor: "pointer",
          transition: "border-color .15s, box-shadow .15s",
          boxShadow: open ? 2 : 0,
          "&:hover": { borderColor: "primary.main" },
        }}
      >
        <Typography
          variant="caption"
          sx={{
            whiteSpace: "nowrap",
            fontWeight: 700,
            // Hidden on mobile so the bar + % + clock all fit the slim top bar;
            // the full breakdown is one tap away in the popover.
            display: { xs: "none", md: "block" },
          }}
        >
          {t("courses.player.progressCount", { completed, total })}
        </Typography>
        <LinearProgress
          variant="determinate"
          value={pct}
          sx={{ flex: 1, height: 8, borderRadius: 999 }}
        />
        <Typography
          variant="caption"
          sx={{ color: "text.secondary", whiteSpace: "nowrap", minWidth: 34, textAlign: "right" }}
        >
          {pct}%
        </Typography>
        <ExpandMore
          sx={{
            fontSize: 20,
            color: "text.secondary",
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform .2s",
          }}
        />
      </Box>

      <Popover
        open={open}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        transformOrigin={{ vertical: "top", horizontal: "center" }}
        slotProps={{
          paper: {
            sx: { mt: 1, p: 2.5, borderRadius: "18px", width: 360, maxWidth: "92vw" },
          },
        }}
      >
        <Stack direction="row" sx={{ alignItems: "baseline", justifyContent: "space-between" }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t("courses.player.progressTitle")}
          </Typography>
          <Typography variant="h6" sx={{ color: "primary.main", fontWeight: 800 }}>
            {pct}%
          </Typography>
        </Stack>
        <Typography variant="caption" color="text.secondary">
          {t("courses.player.progressCount", { completed, total })}
        </Typography>
        {pct === 100 && courseId && !preview && (
          <Box sx={{ mt: 1.5 }}>
            <Button
              id={`player-cert-download-${courseId}`}
              variant="contained"
              color="success"
              fullWidth
              startIcon={
                downloading ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <FileDownloadIcon />
                )
              }
              disabled={downloading}
              onClick={handleDownload}
              sx={{ borderRadius: "10px", textTransform: "none", py: 1, fontWeight: 700 }}
            >
              {t("courses.player.downloadCert")}
            </Button>
          </Box>
        )}
        <Divider sx={{ my: 1.5 }} />

        <Stack spacing={1.5}>
          {byType.map((row) => {
            const Icon = TYPE_ICON[row.type] ?? MenuBookOutlined;
            const done = row.total > 0 && row.completed >= row.total;
            const rpct = row.total > 0 ? Math.round((row.completed / row.total) * 100) : 0;
            return (
              <Box key={row.type}>
                <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 0.5 }}>
                  <Box
                    sx={{
                      display: "flex",
                      width: 28,
                      height: 28,
                      borderRadius: "9px",
                      alignItems: "center",
                      justifyContent: "center",
                      bgcolor: done ? "success.main" : "action.hover",
                      color: done ? "common.white" : "primary.main",
                    }}
                  >
                    <Icon sx={{ fontSize: 17 }} />
                  </Box>
                  <Typography variant="body2" sx={{ flex: 1, fontWeight: 500 }}>
                    {labelForType(row.type, t)}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 700, color: done ? "success.main" : "text.secondary" }}
                  >
                    {row.completed}/{row.total}
                  </Typography>
                  {done ? <CheckCircle sx={{ fontSize: 17, color: "success.main" }} /> : null}
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={rpct}
                  sx={{
                    height: 5,
                    borderRadius: 999,
                    ...(done && { "& .MuiLinearProgress-bar": { bgcolor: "success.main" } }),
                  }}
                />
              </Box>
            );
          })}
        </Stack>
      </Popover>
    </>
  );
}
