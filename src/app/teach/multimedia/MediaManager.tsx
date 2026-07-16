"use client";

import {
  Box,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Pagination,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { HeadphonesIcon, ImageIcon, VideoIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
import ModernTextField from "@/components/ModernTextField";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { FEATURES } from "@/configs/features";
import { useLimit } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate } from "@/utils/format";

export type MediaKind = "VIDEO" | "AUDIO" | "IMAGE";

export interface AssetRow {
  id: string;
  kind: MediaKind;
  provider: string;
  status: "UPLOADING" | "READY" | "FAILED";
  bunnyVideoId: string | null;
  url: string | null;
  providerKey?: string | null;
  name: string;
  description: string | null;
  sizeBytes: number | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  ownerId: string | null;
  courseId: string | null;
  thumbnailUrl: string | null;
  usedCount: number | null;
  createdAt: string;
  updatedAt: string;
}

const PAGE_SIZE = 24;

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i === 0 || n >= 10 ? 0 : 1)} ${units[i]}`;
}

function formatDuration(sec: number | null): string {
  if (!sec || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const KIND_META: Record<MediaKind, { icon: typeof VideoIcon; labelKey: string }> = {
  VIDEO: { icon: VideoIcon, labelKey: "teach.media.kindVideo" },
  AUDIO: { icon: HeadphonesIcon, labelKey: "teach.media.kindAudio" },
  IMAGE: { icon: ImageIcon, labelKey: "teach.media.kindImage" },
};

/**
 * MediaManager — the /teach/multimedia asset table (D-198). Lists the teacher's
 * uploaded video/audio/image with computed usage + a storage-quota bar. The
 * detail drawer + delete/replace flows are layered on in Task 11.
 */
export default function MediaManager() {
  const { t, locale } = useTranslation();
  const capMb = useLimit(FEATURES.STORAGE_MAX_MB);

  const [rows, setRows] = useState<AssetRow[]>([]);
  const [total, setTotal] = useState(0);
  const [usedBytes, setUsedBytes] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"" | MediaKind>("");
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (q.trim()) params.set("q", q.trim());
      if (kind) params.set("kind", kind);
      if (unusedOnly) params.set("unusedOnly", "1");
      const res = await fetch(`/api/media/assets?${params}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setRows(json.data.assets);
      setTotal(json.data.total);
      setUsedBytes(json.data.usedBytes ?? 0);
    } catch {
      setError(t("teach.media.genericError"));
    } finally {
      setLoading(false);
    }
  }, [page, q, kind, unusedOnly, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const capBytes = capMb * 1024 * 1024;
  const usedPct = capBytes > 0 ? Math.min(100, Math.round((usedBytes / capBytes) * 100)) : 0;
  const pageCount = Math.ceil(total / PAGE_SIZE);

  const usageChip = (r: AssetRow) => {
    if (r.usedCount === null)
      return <ModernChip tone="neutral" label={t("teach.media.inUseUnknown")} />;
    if (r.usedCount === 0) return <ModernChip tone="neutral" label={t("teach.media.notUsed")} />;
    return <ModernChip tone="info" label={t("teach.media.inUseCount", { count: r.usedCount })} />;
  };

  const columns: ModernTableColumn<AssetRow>[] = [
    {
      key: "preview",
      title: t("teach.media.colPreview"),
      width: "84px",
      renderFn: (r) => (
        <Box
          sx={{
            width: 64,
            height: 40,
            borderRadius: 1,
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            bgcolor: "action.hover",
            color: "text.secondary",
          }}
        >
          {r.thumbnailUrl || (r.kind === "IMAGE" && r.url) ? (
            <Box
              component="img"
              src={r.thumbnailUrl ?? r.url ?? undefined}
              alt=""
              sx={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : r.kind === "AUDIO" ? (
            <HeadphonesIcon size={18} />
          ) : (
            <VideoIcon size={18} />
          )}
        </Box>
      ),
    },
    {
      key: "name",
      title: t("teach.media.colName"),
      renderFn: (r) => (
        <Stack sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
            {r.name}
          </Typography>
          {r.description ? (
            <Typography variant="caption" color="text.secondary" noWrap>
              {r.description}
            </Typography>
          ) : null}
        </Stack>
      ),
    },
    {
      key: "kind",
      title: t("teach.media.colKind"),
      width: "120px",
      renderFn: (r) => {
        const Icon = KIND_META[r.kind].icon;
        return (
          <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
            <Icon size={16} />
            <Typography variant="body2">{t(KIND_META[r.kind].labelKey)}</Typography>
          </Stack>
        );
      },
    },
    {
      key: "sizeBytes",
      title: t("teach.media.colSize"),
      width: "100px",
      renderFn: (r) => (
        <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {formatBytes(r.sizeBytes)}
        </Typography>
      ),
    },
    {
      key: "durationSec",
      title: t("teach.media.colDuration"),
      width: "100px",
      renderFn: (r) => (
        <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {r.kind === "VIDEO" || r.kind === "AUDIO" ? formatDuration(r.durationSec) : "—"}
        </Typography>
      ),
    },
    {
      key: "usedCount",
      title: t("teach.media.colUsage"),
      width: "140px",
      renderFn: usageChip,
    },
    {
      key: "updatedAt",
      title: t("teach.media.colUpdated"),
      width: "130px",
      renderFn: (r) => (
        <Typography variant="body2" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
          {formatDate(r.updatedAt, locale)}
        </Typography>
      ),
    },
  ];

  return (
    <PageContainer tier="wide">
      <PageHeader
        eyebrow={t("teach.media.eyebrow")}
        title={t("teach.media.title")}
        subtitle={t("teach.media.subtitle")}
        action={
          <Box sx={{ minWidth: 220 }}>
            <Typography variant="caption" color="text.secondary">
              {t("teach.media.storageUsed", {
                used: formatBytes(usedBytes),
                cap: formatBytes(capBytes),
              })}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={usedPct}
              color={usedPct >= 90 ? "warning" : "primary"}
              sx={{ mt: 0.5, borderRadius: 1, height: 6 }}
            />
          </Box>
        }
      />

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      <ModernPanel
        title={t("teach.media.listTitle")}
        count={total || undefined}
        toolbar={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
            sx={{ alignItems: "center" }}
          >
            <ModernTextField
              size="small"
              kind="search"
              placeholder={t("teach.media.search")}
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
              onClear={() => {
                setPage(1);
                setQ("");
              }}
              sx={{ flex: 1 }}
            />
            <ModernTextField
              select
              size="small"
              label={t("teach.media.filterKind")}
              value={kind}
              onChange={(e) => {
                setPage(1);
                setKind(e.target.value as "" | MediaKind);
              }}
              sx={{ minWidth: 160 }}
            >
              <MenuItem value="">{t("teach.media.allKinds")}</MenuItem>
              <MenuItem value="VIDEO">{t("teach.media.kindVideo")}</MenuItem>
              <MenuItem value="AUDIO">{t("teach.media.kindAudio")}</MenuItem>
              <MenuItem value="IMAGE">{t("teach.media.kindImage")}</MenuItem>
            </ModernTextField>
            <FormControlLabel
              control={
                <Checkbox
                  checked={unusedOnly}
                  onChange={(e) => {
                    setPage(1);
                    setUnusedOnly(e.target.checked);
                  }}
                />
              }
              label={t("teach.media.unusedOnly")}
            />
          </Stack>
        }
        bodyPadding={false}
      >
        <ModernTable<AssetRow>
          columns={columns}
          data={rows}
          rowKey="id"
          paginated={false}
          loading={loading}
          emptyMessage={t("teach.media.empty")}
          flush
        />
        {pageCount > 1 ? (
          <Stack sx={{ alignItems: "center", py: 2 }}>
            <Pagination
              count={pageCount}
              page={page}
              onChange={(_, p) => setPage(p)}
              color="primary"
              shape="rounded"
            />
          </Stack>
        ) : null}
      </ModernPanel>
    </PageContainer>
  );
}
