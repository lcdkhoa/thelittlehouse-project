"use client";

import AudiotrackOutlinedIcon from "@mui/icons-material/AudiotrackOutlined";
import PermMediaOutlinedIcon from "@mui/icons-material/PermMediaOutlined";
import { Box, CircularProgress, Grid, Stack, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

export interface PickedLibraryAsset {
  url: string;
  bunnyVideoId: string | null;
  durationSec: number | null;
  name: string;
}

// Shape of a row from GET /api/media/assets that this picker consumes.
interface AssetRow {
  bunnyVideoId: string | null;
  url: string | null;
  name: string;
  thumbnailUrl: string | null;
  durationSec: number | null;
}

/**
 * MediaLibraryPicker — lists the current user's previously uploaded, READY assets
 * of a given kind (from the D-198 media registry) so a lesson/quiz can reuse one
 * instead of re-uploading. Grid of thumbnails for VIDEO/IMAGE, a name list for
 * AUDIO. Generalised from the video-only VideoLibraryPicker (D-246).
 */
export default function MediaLibraryPicker({
  kind,
  onPick,
}: {
  kind: "VIDEO" | "AUDIO" | "IMAGE";
  onPick: (asset: PickedLibraryAsset) => void;
}) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<AssetRow[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setError(false);
    setQ("");
    (async () => {
      try {
        const res = await fetch(`/api/media/assets?kind=${kind}&status=READY`);
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) throw new Error();
        // VIDEO needs both a Bunny id and a derived HLS url to be playable; audio
        // and image only need the public url.
        const list = (json.data.assets as AssetRow[]).filter((a) =>
          kind === "VIDEO" ? a.bunnyVideoId && a.url : !!a.url,
        );
        setRows(list);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    return needle ? rows.filter((r) => r.name.toLowerCase().includes(needle)) : rows;
  }, [rows, q]);

  const pick = (r: AssetRow) =>
    onPick({
      url: r.url as string,
      bunnyVideoId: r.bunnyVideoId,
      durationSec: r.durationSec,
      name: r.name,
    });

  if (error) return <ModernAlert severity="error">{t("editor.media.libraryError")}</ModernAlert>;
  if (rows === null)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
        <CircularProgress size={28} />
      </Box>
    );
  if (rows.length === 0) {
    const emptyKey =
      kind === "VIDEO"
        ? "editor.media.libraryEmptyVideo"
        : kind === "AUDIO"
          ? "editor.media.libraryEmptyAudio"
          : "editor.media.libraryEmptyImage";
    return (
      <ModernEmptyState
        icon={kind === "AUDIO" ? <AudiotrackOutlinedIcon /> : <PermMediaOutlinedIcon />}
        title={t(emptyKey)}
        description={t("editor.media.libraryHint")}
      />
    );
  }

  return (
    <Stack spacing={2}>
      <ModernTextField
        placeholder={t("editor.media.librarySearch")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        fullWidth
        size="small"
      />
      {kind === "AUDIO" ? (
        <Stack spacing={0.75} sx={{ maxHeight: 360, overflowY: "auto" }}>
          {filtered.map((r, i) => (
            <Box
              key={`${r.url}-${i}`}
              role="button"
              tabIndex={0}
              onClick={() => pick(r)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") pick(r);
              }}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                p: 1,
                borderRadius: 2,
                border: "1px solid",
                borderColor: "divider",
                cursor: "pointer",
                "&:hover": { borderColor: "primary.main" },
                "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
              }}
            >
              <AudiotrackOutlinedIcon fontSize="small" />
              <Typography variant="body2" noWrap sx={{ flex: 1 }}>
                {r.name}
              </Typography>
            </Box>
          ))}
        </Stack>
      ) : (
        <Grid container spacing={1.5} sx={{ maxHeight: 360, overflowY: "auto" }}>
          {filtered.map((r, i) => (
            <Grid key={`${r.url ?? r.name}-${i}`} size={{ xs: 6, sm: 4 }}>
              <Box
                role="button"
                tabIndex={0}
                onClick={() => pick(r)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") pick(r);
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
                  src={(kind === "IMAGE" ? r.url : r.thumbnailUrl) ?? undefined}
                  alt=""
                  sx={{
                    width: "100%",
                    aspectRatio: "16 / 9",
                    objectFit: "cover",
                    display: "block",
                    bgcolor: "action.hover",
                  }}
                />
                <Box sx={{ p: 0.75 }}>
                  <Typography variant="caption" sx={{ display: "block" }} noWrap>
                    {r.name}
                  </Typography>
                </Box>
              </Box>
            </Grid>
          ))}
        </Grid>
      )}
    </Stack>
  );
}
