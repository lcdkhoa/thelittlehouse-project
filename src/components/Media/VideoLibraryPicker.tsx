"use client";

import VideoLibraryOutlinedIcon from "@mui/icons-material/VideoLibraryOutlined";
import { Box, CircularProgress, Grid, Stack, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

interface LibraryVideo {
  bunnyVideoId: string;
  url: string;
  title: string;
  courseTitle: string;
  thumbnailUrl: string;
  durationMinutes: number | null;
  updatedAt: string;
}

/**
 * VideoLibraryPicker — lists the signed-in teacher's previously uploaded Bunny
 * videos (GET /api/media/video/library) so a lesson can reuse one instead of
 * re-uploading. Rendered inside the "library" tab of MediaSourceDialog.
 */
export default function VideoLibraryPicker({
  onPick,
}: {
  onPick: (v: { bunnyVideoId: string; url: string; durationMinutes: number | null }) => void;
}) {
  const { t } = useTranslation();
  const [videos, setVideos] = useState<LibraryVideo[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/media/video/library");
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) throw new Error();
        setVideos(json.data.videos);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    if (!videos) return [];
    const needle = q.trim().toLowerCase();
    if (!needle) return videos;
    return videos.filter((v) => v.title.toLowerCase().includes(needle));
  }, [videos, q]);

  if (error) return <ModernAlert severity="error">{t("editor.media.libraryError")}</ModernAlert>;
  if (videos === null)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
        <CircularProgress size={28} />
      </Box>
    );
  if (videos.length === 0)
    return (
      <ModernEmptyState
        icon={<VideoLibraryOutlinedIcon />}
        title={t("editor.media.libraryEmpty")}
        description={t("editor.media.libraryHint")}
      />
    );

  return (
    <Stack spacing={2}>
      <ModernTextField
        placeholder={t("editor.media.librarySearch")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        fullWidth
        size="small"
      />
      <Grid container spacing={1.5} sx={{ maxHeight: 360, overflowY: "auto" }}>
        {filtered.map((v) => (
          <Grid key={v.bunnyVideoId} size={{ xs: 6, sm: 4 }}>
            <Box
              role="button"
              tabIndex={0}
              onClick={() =>
                onPick({ bunnyVideoId: v.bunnyVideoId, url: v.url, durationMinutes: v.durationMinutes })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ")
                  onPick({ bunnyVideoId: v.bunnyVideoId, url: v.url, durationMinutes: v.durationMinutes });
              }}
              sx={{
                cursor: "pointer",
                borderRadius: 2,
                overflow: "hidden",
                border: "1px solid",
                borderColor: "divider",
                "&:hover": { borderColor: "primary.main" },
                "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
              }}
            >
              <Box
                component="img"
                src={v.thumbnailUrl}
                alt=""
                sx={{
                  width: "100%",
                  aspectRatio: "16 / 9",
                  objectFit: "cover",
                  display: "block",
                  bgcolor: "common.black",
                }}
              />
              <Box sx={{ p: 0.75 }}>
                <Typography variant="caption" sx={{ display: "block" }} noWrap>
                  {v.title}
                </Typography>
                {v.courseTitle ? (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", fontSize: "0.65rem" }}
                    noWrap
                  >
                    {v.courseTitle}
                  </Typography>
                ) : null}
              </Box>
            </Box>
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}
