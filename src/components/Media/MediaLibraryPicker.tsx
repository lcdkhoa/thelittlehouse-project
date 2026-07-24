"use client";

import AudiotrackOutlinedIcon from "@mui/icons-material/AudiotrackOutlined";
import PermMediaOutlinedIcon from "@mui/icons-material/PermMediaOutlined";
import { Box, CircularProgress, Grid, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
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

const SEARCH_DEBOUNCE_MS = 300;

/**
 * MediaLibraryPicker — lists the current user's previously uploaded assets of a
 * given kind (from the D-198 media registry) so a lesson/quiz can reuse one
 * instead of re-uploading. Grid of thumbnails for VIDEO/IMAGE, a name list for
 * AUDIO. Generalised from the video-only VideoLibraryPicker (D-246).
 *
 * Search is server-side + debounced (D-247): the assets endpoint paginates, so
 * filtering the loaded page alone would miss files beyond the first page. The
 * query goes to the API's `q` param instead.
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
  const [debouncedQ, setDebouncedQ] = useState("");

  // Reset to the loading state whenever the kind changes (the dialog reuses one
  // mounted picker per media kind).
  useEffect(() => {
    setRows(null);
    setError(false);
    setQ("");
    setDebouncedQ("");
  }, [kind]);

  // Debounce the search box so typing doesn't fire a request per keystroke.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQ(q.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    setError(false);
    (async () => {
      try {
        const params = new URLSearchParams({ kind });
        // Audio has no server-side processing step, so its assets never leave the
        // UPLOADING state (spec §5 — no completion ping). Only VIDEO/IMAGE ever
        // reach READY, so gating audio on READY would hide every audio file (the
        // "library shows nothing" bug, D-247).
        if (kind !== "AUDIO") params.set("status", "READY");
        if (debouncedQ) params.set("q", debouncedQ);
        const res = await fetch(`/api/media/assets?${params.toString()}`);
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
  }, [kind, debouncedQ]);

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

  // Genuinely empty library (no search active) → the onboarding empty state.
  if (rows.length === 0 && !debouncedQ) {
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
      {rows.length === 0 ? (
        // A search that matched nothing — keep the box so the query can be refined.
        <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
          {t("editor.media.libraryNoMatch")}
        </Typography>
      ) : kind === "AUDIO" ? (
        <Stack spacing={0.75} sx={{ maxHeight: 360, overflowY: "auto" }}>
          {rows.map((r, i) => (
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
          {rows.map((r, i) => (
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
