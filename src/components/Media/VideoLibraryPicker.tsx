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
  thumbnailUrl: string | null;
  durationSec: number | null;
}

// Shape of a VIDEO row from GET /api/media/assets (the fields this picker uses).
interface AssetRow {
  bunnyVideoId: string | null;
  url: string | null;
  name: string;
  thumbnailUrl: string | null;
  durationSec: number | null;
}

/**
 * VideoLibraryPicker — lists the teacher's previously uploaded, ready Bunny
 * videos from the media asset registry (GET /api/media/assets?kind=VIDEO) so a
 * lesson can reuse one instead of re-uploading. Rendered inside the "library"
 * tab of MediaSourceDialog. (Replaced the lesson-scanning library route, D-198.)
 */
export default function VideoLibraryPicker({
  onPick,
}: {
  onPick: (v: { bunnyVideoId: string; url: string; durationSec: number | null }) => void;
}) {
  const { t } = useTranslation();
  const [videos, setVideos] = useState<LibraryVideo[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/media/assets?kind=VIDEO&status=READY");
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) throw new Error();
        const rows = (json.data.assets as AssetRow[])
          .filter((a) => a.bunnyVideoId && a.url)
          .map((a) => ({
            bunnyVideoId: a.bunnyVideoId as string,
            url: a.url as string,
            title: a.name,
            thumbnailUrl: a.thumbnailUrl,
            durationSec: a.durationSec,
          }));
        setVideos(rows);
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
                onPick({ bunnyVideoId: v.bunnyVideoId, url: v.url, durationSec: v.durationSec })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ")
                  onPick({ bunnyVideoId: v.bunnyVideoId, url: v.url, durationSec: v.durationSec });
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
                src={v.thumbnailUrl ?? undefined}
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
              </Box>
            </Box>
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}
