"use client";

import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  InputAdornment,
  LinearProgress,
  Link as MuiLink,
  Pagination,
  Stack,
  Typography,
} from "@mui/material";
import NextLink from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import ModernCopyButton from "@/components/Buttons/ModernCopyButton";
import { CheckIcon, HeadphonesIcon, ImageIcon, SparkleIcon, VideoIcon } from "@/components/icons";
import MediaSourceDialog, { type MediaSourceResult } from "@/components/Media/MediaSourceDialog";
import MediaUploadDialog from "@/components/Media/MediaUploadDialog";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernFormDrawer, { DrawerSection } from "@/components/ModernFormDrawer";
import ModernPanel from "@/components/ModernPanel";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
import ModernTabs from "@/components/ModernTabs";
import ModernTextField from "@/components/ModernTextField";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { TRANSCRIPT_MAX_LEN } from "@/lib/audio-transcript";
import { hoverScrollbarSx } from "@/lib/course-settings";
import { FEATURES } from "@/configs/features";
import { useLimit } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { apiFilterParams, type FilterValues } from "@/lib/filter-params";
import { attachHls, isHlsUrl } from "@/utils/attach-hls";
import { formatDate } from "@/utils/format";

interface UsageRef {
  // Union phải khớp `UsageRef` của server (`src/lib/media-usage.ts`).
  kind: "lesson" | "course" | "bank" | "avatar";
  lessonId?: string;
  lessonTitle?: string;
  courseId?: string;
  courseSlug?: string;
  label: string;
  /** Nhãn i18n cho ref không mang dữ liệu người dùng (ảnh đại diện). */
  labelKey?: string;
}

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
  /** Transcript of an AUDIO asset (D-251); null for other kinds / not written yet. */
  transcript?: string | null;
  /** Vòng đời một lần chạy ASR (D-394). Chỉ endpoint CHI TIẾT trả hai trường này. */
  transcriptStatus?: string | null;
  /** KHOÁ i18n của lý do hỏng, không phải câu hoàn chỉnh (D-317). */
  transcriptError?: string | null;
  sizeBytes: number | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  ownerId: string | null;
  courseId: string | null;
  thumbnailUrl: string | null;
  /**
   * Hai trường ĐI CÙNG NHAU (bất biến #5). Từ pha B `usedCount` là SỐ cho mọi
   * loại — cái chưa chắc chắn nằm ở `usageComplete`, không nằm ở một số `null`.
   */
  usedCount: number;
  usageComplete: boolean;
  createdAt: string;
  updatedAt: string;
  /** Có giá trị = đang trong thùng rác (spec 2026-08-08). */
  deletedAt?: string | null;
  /** Số ngày còn lại trước khi purge — do SERVER tính (`media-trash.ts` là
   *  server-only), để client không nhân đôi hằng số 7 ngày. */
  daysLeft?: number | null;
}

type Tab = "active" | "trash";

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
export default function MediaManager({ isAdmin = false }: { isAdmin?: boolean }) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const capMb = useLimit(FEATURES.STORAGE_MAX_MB);

  const [rows, setRows] = useState<AssetRow[]>([]);
  const [total, setTotal] = useState(0);
  const [usedBytes, setUsedBytes] = useState(0);
  // Rác VẪN tính vào quota (quyết định owner), nên con số này phải hiện ra —
  // nếu không, giáo viên hết chỗ mà không hiểu vì sao.
  const [trashedBytes, setTrashedBytes] = useState(0);
  const [trashedCount, setTrashedCount] = useState(0);
  // Cầu chì của bất biến #5 còn mở ⇒ bộ lọc "chưa dùng" cố ý trả 0 dòng. Không
  // nói ra thì người dùng đọc "không có tệp nào khớp" — cũng là một lời nói dối.
  const [indexIncomplete, setIndexIncomplete] = useState(false);
  const [tab, setTab] = useState<Tab>("active");
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<FilterValues>({});
  const [courseFacet, setCourseFacet] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Bulk selection (current page) + bulk delete.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Detail drawer + its edit form + usage list.
  const [selected, setSelected] = useState<AssetRow | null>(null);
  const [usage, setUsage] = useState<UsageRef[] | null>(null);
  /** Nơi có tham chiếu nhưng người xem không được phép thấy (spec §6). */
  const [usageHidden, setUsageHidden] = useState(0);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  // Transcript of the selected AUDIO asset (D-251). Lives on the FILE, so editing
  // it here updates every question/lesson that reuses the clip.
  const [editTranscript, setEditTranscript] = useState("");
  // Bản transcript server đang giữ — mốc để biết giáo viên có SỬA ô hay không (D-397).
  // Server đóng dấu `transcriptSource: manual` mỗi khi PATCH có trường `transcript`, nên
  // gửi lại nguyên văn bản máy tạo là khai nó thành người gõ.
  const [savedTranscript, setSavedTranscript] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [busy, setBusy] = useState(false);
  // Transcript tự động (D-394). Cờ bận RIÊNG, không dùng chung `busy`/`savingMeta`:
  // dùng chung thì một cú bấm làm quay cả nút Xoá lẫn nút Lưu.
  const [asrBusy, setAsrBusy] = useState(false);
  const [asrStatus, setAsrStatus] = useState<string | null>(null);
  const [asrError, setAsrError] = useState<string | null>(null);
  const [asrConfirmOpen, setAsrConfirmOpen] = useState(false);
  // The drawer's edit form owns its own error state — the page-level `error`
  // banner belongs to the LIST request, and one must not clear the other.
  const meta = useFormErrors({
    t,
    idPrefix: "media",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.media.genericError"), system: t("teach.media.genericError") },
  });

  // Delete confirm + the two-step replace flow.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [replaceSourceOpen, setReplaceSourceOpen] = useState(false);
  // 0 = no dialog, 1 = consequences, 2 = final confirm.
  const [replaceStep, setReplaceStep] = useState<0 | 1 | 2>(0);
  const [pendingAssetId, setPendingAssetId] = useState<string | null>(null);

  const filterConfig: FilterGroup[] = [
    {
      name: "kind",
      label: t("teach.media.filterKind"),
      type: "multiselect",
      options: [
        { value: "VIDEO", label: t("teach.media.kindVideo") },
        { value: "AUDIO", label: t("teach.media.kindAudio") },
        { value: "IMAGE", label: t("teach.media.kindImage") },
      ],
    },
    {
      name: "courseId",
      label: t("teach.media.filterCourse"),
      type: "multiselect",
      searchable: true,
      options: courseFacet.map((c) => ({ value: c.id, label: c.title })),
    },
    {
      // Nhãn NHÓM phải khác nhãn CHIP — dùng cùng một chuỗi thì popup hiện hai
      // dòng chữ y hệt nhau liền nhau, và test cũng không phân biệt được cái nào.
      name: "unusedOnly",
      label: t("teach.media.filterUsage"),
      type: "single",
      options: [{ value: "1", label: t("teach.media.unusedOnly") }],
    },
    {
      name: "created",
      label: t("teach.media.filterCreated"),
      type: "dateRange",
    },
  ];

  const load = useCallback(async () => {
    setLoading(true);
    setSelectedIds(new Set());
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (tab === "trash") params.set("trashed", "1");
      if (q.trim()) params.set("q", q.trim());
      // `apiFilterParams` tự nở nhóm ngày thành `from`/`to`; `unusedOnly` là
      // nhóm `single` giá trị "1" nên serialize thẳng ra `unusedOnly=1`.
      for (const [key, val] of Object.entries(apiFilterParams(filters, filterConfig))) {
        params.set(key, val);
      }
      const res = await fetch(`/api/media/assets?${params}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setRows(json.data.assets);
      setTotal(json.data.total);
      setUsedBytes(json.data.usedBytes ?? 0);
      setTrashedBytes(json.data.trashedBytes ?? 0);
      setTrashedCount(json.data.trashedCount ?? 0);
      setIndexIncomplete(json.data.indexIncomplete ?? false);
      setCourseFacet(json.data.facets?.courses ?? []);
    } catch {
      setError(t("teach.media.genericError"));
    } finally {
      setLoading(false);
    }
    // filterConfig is rebuilt each render from t + courseFacet; serialize only
    // needs group names/types, so we depend on filters (and page/q) instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [page, q, filters, tab, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDrawer = useCallback(async (row: AssetRow) => {
    setSelected(row);
    setEditName(row.name);
    setEditDescription(row.description ?? "");
    // Seeded from the row, then corrected by the detail response below: the LIST
    // endpoint doesn't carry the transcript, only the detail one does (D-251).
    setEditTranscript(row.transcript ?? "");
    setSavedTranscript(row.transcript ?? "");
    setUsage(null);
    setUsageHidden(0);
    setAsrStatus(null);
    setAsrError(null);
    try {
      const res = await fetch(`/api/media/assets/${row.id}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setUsage(json.data.usage as UsageRef[]);
        setUsageHidden((json.data.usageHidden as number) ?? 0);
        const loaded = (json.data.asset?.transcript as string | null) ?? "";
        setEditTranscript(loaded);
        setSavedTranscript(loaded);
        setAsrStatus((json.data.asset?.transcriptStatus as string | null) ?? null);
        setAsrError((json.data.asset?.transcriptError as string | null) ?? null);
      } else setUsage([]);
    } catch {
      setUsage([]);
    }
  }, []);

  const closeDrawer = () => {
    setSelected(null);
    setUsage(null);
    setUsageHidden(0);
    setAsrStatus(null);
    setAsrError(null);
  };

  /**
   * Server chỉ trả KHOÁ i18n (D-317). Hai dạng khoá tồn tại: khoá đầy đủ
   * (`errors.asr.audioOnly`) và mã ngắn (`ASR_UPSTREAM`). `translate()` trả về CHÍNH
   * cái khoá khi thiếu bản dịch (`src/i18n/index.ts:44`), nên phải so lại và lùi về
   * câu chung — nếu không giáo viên sẽ đọc thấy đúng chuỗi `ASR_UPSTREAM` trên màn hình.
   */
  const asrMessage = (key: string): string => {
    const full = key.startsWith("errors.") ? key : `errors.asr.${key}`;
    const text = t(full);
    return text === full ? t("errors.asr.ASR_UNKNOWN") : text;
  };

  const asrRunningNow = asrStatus === "PENDING" || asrStatus === "RUNNING";

  /** Đọc lại trạng thái ASR của tệp đang mở. Trả về trạng thái mới nhất đọc được. */
  const readAsrState = useCallback(async (assetId: string) => {
    const res = await fetch(`/api/media/assets/${assetId}`);
    const json = await res.json();
    if (!res.ok || !json.success) return null;
    const status = (json.data.asset?.transcriptStatus as string | null) ?? null;
    return {
      status,
      error: (json.data.asset?.transcriptError as string | null) ?? null,
      transcript: (json.data.asset?.transcript as string | null) ?? "",
    };
  }, []);

  // Hỏi lại trạng thái trong lúc job chạy nền. Cờ `cancelled` là bắt buộc: đóng drawer
  // hay chuyển sang tệp khác giữa chừng mà vẫn ghi state thì giáo viên thấy trạng thái
  // của MỘT TỆP KHÁC.
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    if (!selectedId || !asrRunningNow) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const next = await readAsrState(selectedId);
        if (cancelled || !next) return;
        setAsrStatus(next.status);
        setAsrError(next.error);
        // Nạp lại ô transcript khi xong. Thiếu bước này thì giáo viên bấm Lưu và GHI ĐÈ
        // kết quả vừa tạo bằng nội dung cũ còn nằm trong ô.
        if (next.status === "DONE") {
          setEditTranscript(next.transcript);
          setSavedTranscript(next.transcript);
        }
      } catch {
        /* mạng chập chờn — lượt sau hỏi lại */
      }
    }, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selectedId, asrRunningNow, readAsrState]);

  /**
   * Xin một lần chạy ASR. `overwrite` chỉ được bật sau khi giáo viên xác nhận trong hộp
   * thoại — ghi đè công sức gõ tay phải là hành động có ý.
   */
  const startAsr = async (overwrite = false) => {
    if (!selected) return;
    setAsrBusy(true);
    setAsrError(null);
    try {
      const res = await fetch(
        `/api/media/assets/${selected.id}/transcribe${overwrite ? "?overwrite=1" : ""}`,
        { method: "POST" },
      );
      const json = await res.json().catch(() => null);
      if (res.status === 409 && json?.error === "ASR_TRANSCRIPT_EXISTS") {
        setAsrConfirmOpen(true);
        return;
      }
      if (!res.ok || !json?.success) {
        // Tầng 2 (D-317): lỗi nghiệp vụ ⇒ banner ngay trong form, KHÔNG phải toast.
        setAsrError(String(json?.error ?? "ASR_UNKNOWN"));
        return;
      }
      setAsrStatus("PENDING");
      setAsrConfirmOpen(false);
    } catch {
      // Tầng 3: mất mạng / hệ thống ⇒ toast.
      snackbar.error(t("errors.network"));
    } finally {
      setAsrBusy(false);
    }
  };

  const toggleOne = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allOnPageSelected = rows.length > 0 && rows.every((r) => selectedIds.has(r.id));
  const someOnPageSelected = rows.some((r) => selectedIds.has(r.id));
  const toggleAll = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) rows.forEach((r) => next.delete(r.id));
      else rows.forEach((r) => next.add(r.id));
      return next;
    });

  // Bulk delete reuses the per-asset DELETE endpoint (its RBAC / 409-in-use /
  // admin-force + reference-clearing are already vetted) in a sequential loop.
  // Teacher: an in-use file is skipped locally (a sure 409); admin: force-deletes.
  const doBulkDelete = async () => {
    setBulkBusy(true);
    let deleted = 0;
    let skipped = 0;
    let failed = 0;
    for (const id of selectedIds) {
      const row = rows.find((r) => r.id === id);
      // `?? 0` giờ CHỈ còn nghĩa "không tìm thấy dòng trên trang này"; nó không
      // còn là cửa hậu cho ảnh nữa. Hệ quả cố ý của pha B: ảnh đang dùng bị giáo
      // viên bỏ qua / admin force, y như video và âm thanh.
      const used = row?.usedCount ?? 0;
      if (!isAdmin && used > 0) {
        skipped += 1;
        continue;
      }
      const forced = isAdmin && used > 0;
      try {
        const res = await fetch(`/api/media/assets/${id}${forced ? "?force=1" : ""}`, {
          method: "DELETE",
        });
        if (res.ok) deleted += 1;
        else if (res.status === 409) skipped += 1;
        else failed += 1;
      } catch {
        failed += 1;
      }
    }
    setBulkBusy(false);
    setBulkOpen(false);
    const parts = [t("teach.media.bulkDeleted", { count: deleted })];
    if (skipped) parts.push(t("teach.media.bulkSkippedInUse", { count: skipped }));
    if (failed) parts.push(t("teach.media.bulkFailed", { count: failed }));
    const msg = parts.join(" ");
    if (failed) snackbar.error(msg);
    else snackbar.success(msg);
    await load();
  };

  /** Mirrors the route's patch schema: a name is required and capped at 300. */
  const metaNameError = (value: string) => {
    const trimmed = value.trim();
    if (trimmed.length === 0 || trimmed.length > 300) return "errors.field.mediaNameRequired";
    return null;
  };

  const saveMeta = async () => {
    /* v8 ignore next -- the Save button that calls this only renders in the
       drawer footer when `selected` is truthy; no UI path invokes it null. */
    if (!selected) return;
    // The Save button is never disabled (spec §7.1), so the name rule is checked
    // here and shown ON the box rather than swallowed by the server round-trip.
    const nameMessage = metaNameError(editName);
    if (nameMessage) {
      meta.applyError(
        { success: false, error: "errors.validation", fields: { name: nameMessage } },
        400,
      );
      return;
    }
    const transcriptValue = editTranscript.trim() || null;
    // Only AUDIO carries a transcript, and only an EDITED one is sent: omitting the key
    // leaves both the text and its `transcriptSource` untouched (D-397).
    const sendTranscript =
      selected.kind === "AUDIO" && transcriptValue !== (savedTranscript.trim() || null);
    setSavingMeta(true);
    try {
      const result = await meta.submit(() =>
        apiFetch(`/api/media/assets/${selected.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editName.trim(),
            description: editDescription.trim() || null,
            ...(sendTranscript ? { transcript: transcriptValue } : {}),
          }),
        }),
      );
      if (result.ok) {
        if (sendTranscript) setSavedTranscript(transcriptValue ?? "");
        snackbar.success(t("teach.media.saved"));
        await load();
      }
    } finally {
      setSavingMeta(false);
    }
  };

  // Tab chính: DELETE mặc định = bỏ vào thùng rác (7 ngày, hoàn tác được).
  // Tab thùng rác: `?permanent=1` = xoá thật, không hoàn tác.
  const doDelete = async () => {
    /* v8 ignore next -- the confirm dialog that calls this only opens via the
       drawer footer's Delete CTA, which only renders when `selected` is set. */
    if (!selected) return;
    const permanent = isTrash;
    const forced = !permanent && isAdmin && selected.usedCount > 0;
    const query = permanent ? "?permanent=1" : forced ? "?force=1" : "";
    setBusy(true);
    try {
      const res = await fetch(`/api/media/assets/${selected.id}${query}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error();
      if (permanent) snackbar.success(t("teach.media.permanentDeleted"));
      // Theo CỜ chứ không theo loại tệp: chưa soi hết mọi nơi thì câu báo phải nói
      // thẳng hậu quả thay vì giả vờ là đã kiểm tra xong. Pha C lật cờ này cho ảnh
      // mà không phải sửa lại chỗ này.
      else if (!selected.usageComplete) snackbar.success(t("teach.media.trashedUnknownUsage"));
      else snackbar.success(t("teach.media.trashed"));
      setDeleteOpen(false);
      closeDrawer();
      await load();
    } catch {
      snackbar.error(t("teach.media.genericError"));
    } finally {
      setBusy(false);
    }
  };

  /** Khôi phục tức thì: bits chưa bao giờ bị xoá, chỉ đường đọc bị chặn. */
  const restoreIds = async (ids: string[]) => {
    let restored = 0;
    let failed = 0;
    for (const id of ids) {
      try {
        const res = await fetch(`/api/media/assets/${id}/restore`, { method: "POST" });
        if (res.ok) restored += 1;
        else failed += 1;
      } catch {
        failed += 1;
      }
    }
    if (failed) snackbar.error(t("teach.media.bulkFailed", { count: failed }));
    else snackbar.success(t("teach.media.restored", { count: restored }));
    await load();
  };

  const doRestore = async () => {
    /* v8 ignore next -- the Restore CTA only renders when `selected` is set. */
    if (!selected) return;
    setBusy(true);
    try {
      await restoreIds([selected.id]);
      closeDrawer();
    } finally {
      setBusy(false);
    }
  };

  const doBulkRestore = async () => {
    setBulkBusy(true);
    try {
      await restoreIds([...selectedIds]);
    } finally {
      setBulkBusy(false);
    }
  };

  const doBulkPermanentDelete = async () => {
    setBulkBusy(true);
    let deleted = 0;
    let failed = 0;
    for (const id of selectedIds) {
      try {
        const res = await fetch(`/api/media/assets/${id}?permanent=1`, { method: "DELETE" });
        if (res.ok) deleted += 1;
        else failed += 1;
      } catch {
        failed += 1;
      }
    }
    setBulkBusy(false);
    setBulkOpen(false);
    const msg = failed
      ? [
          t("teach.media.bulkDeleted", { count: deleted }),
          t("teach.media.bulkFailed", { count: failed }),
        ].join(" ")
      : t("teach.media.bulkDeleted", { count: deleted });
    if (failed) snackbar.error(msg);
    else snackbar.success(msg);
    await load();
  };

  // The upload produced a fully-registered asset B; gate the swap behind two
  // confirmations (spec §8, owner's requirement).
  const onReplacePicked = (result: MediaSourceResult) => {
    setReplaceSourceOpen(false);
    if (!result.assetId) {
      snackbar.error(t("teach.media.genericError"));
      return;
    }
    setPendingAssetId(result.assetId);
    setReplaceStep(1);
  };

  const confirmReplace = async () => {
    /* v8 ignore next -- reachable only through the two-step replace flow,
       which sets pendingAssetId (onReplacePicked) before this dialog can even
       open, and MediaSourceDialog itself only renders when `selected` is set. */
    if (!selected || !pendingAssetId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/media/assets/${selected.id}/replace`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newAssetId: pendingAssetId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error();
      snackbar.success(t("teach.media.replaced"));
      setReplaceStep(0);
      setPendingAssetId(null);
      closeDrawer();
      await load();
    } catch {
      snackbar.error(t("teach.media.genericError"));
    } finally {
      setBusy(false);
    }
  };

  const isTrash = tab === "trash";
  const switchTab = (next: Tab) => {
    if (next === tab) return;
    // Lựa chọn cũ PHẢI bị xoá: giữ lại thì nút hàng loạt của tab này tác động
    // lên những tệp chỉ tồn tại ở tab kia.
    setTab(next);
    setPage(1);
    setSelectedIds(new Set());
    setBulkOpen(false);
    closeDrawer();
  };

  const selectedInUse = !!selected && selected.usedCount > 0;
  // A teacher can't delete a file that's still referenced; an admin can force it.
  const deleteBlockedForTeacher = !isAdmin && selectedInUse;
  const canReplace = selected?.kind === "VIDEO" || selected?.kind === "AUDIO";
  // `?? 0` chỉ chạy khi chưa chọn dòng nào (drawer đóng), lúc đó không hiển thị.
  /* v8 ignore next */
  const displayedUsedCount = selected?.usedCount ?? 0;

  const capBytes = capMb * 1024 * 1024;
  const usedPct = capBytes > 0 ? Math.min(100, Math.round((usedBytes / capBytes) * 100)) : 0;
  const pageCount = Math.ceil(total / PAGE_SIZE);

  // Nhãn quyết định bởi CẶP (usedCount, usageComplete) — bất biến #5:
  // đã soi hết + 0 ⇒ "Chưa dùng"; chưa soi hết + 0 ⇒ "Không xác định";
  // chưa soi hết + n>0 ⇒ "Ít nhất n nơi" (không được nuốt mất con số).
  const usageChip = (r: AssetRow) => {
    if (r.usedCount === 0)
      return (
        <ModernChip
          tone="neutral"
          label={t(r.usageComplete ? "teach.media.notUsed" : "teach.media.inUseUnknown")}
        />
      );
    return (
      <ModernChip
        tone="info"
        label={t(r.usageComplete ? "teach.media.inUseCount" : "teach.media.inUseAtLeast", {
          count: r.usedCount,
        })}
      />
    );
  };

  /** Nơi dùng nào bấm được thì bấm — mỗi bề mặt có một đường sửa riêng. */
  const usageHref = (u: UsageRef) =>
    u.kind === "lesson" && u.lessonId
      ? `/teach/lessons/${u.lessonId}`
      : u.kind === "course" && u.courseId
        ? `/teach/courses/${u.courseId}`
        : u.kind === "bank"
          ? "/teach/questions"
          : null;

  const columns: ModernTableColumn<AssetRow>[] = [
    {
      // Header select-all lives in the selection bar above the table (ModernTable's
      // column `title` is a plain string, so no checkbox node here — avoids touching
      // the shared component).
      key: "__select",
      title: "",
      width: "48px",
      renderFn: (r) => (
        <Checkbox
          size="small"
          checked={selectedIds.has(r.id)}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleOne(r.id)}
          slotProps={{ input: { "aria-label": t("teach.media.selectRow") } }}
          sx={{ p: 0.25 }}
        />
      ),
    },
    {
      key: "name",
      title: t("teach.media.colName"),
      // Long filenames (hyphen runs, no spaces) must wrap — `noWrap` + min-content
      // sizing was forcing the table wider than the panel (horizontal scrollbar).
      // `overflowWrap: anywhere` also shrinks min-content so the column can compress.
      width: "300px",
      renderFn: (r) => (
        <Stack sx={{ minWidth: 0, maxWidth: "100%" }}>
          <Typography
            variant="body2"
            sx={{ fontWeight: 500, overflowWrap: "anywhere", whiteSpace: "normal" }}
          >
            {r.name}
          </Typography>
          {r.description ? (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ overflowWrap: "anywhere", whiteSpace: "normal" }}
            >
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
      width: "88px",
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
      width: "110px",
      renderFn: (r) => (
        <Typography variant="body2" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
          {formatDate(r.updatedAt, locale)}
        </Typography>
      ),
    },
    // Chỉ ở tab thùng rác: đây là con số duy nhất còn quan trọng với một tệp đã
    // xoá — bao lâu nữa thì không cứu được nữa.
    ...(isTrash
      ? ([
          {
            key: "daysLeft",
            title: t("teach.media.colDaysLeft"),
            width: "110px",
            renderFn: (r: AssetRow) => (
              <ModernChip
                tone={(r.daysLeft ?? 0) <= 2 ? "warning" : "neutral"}
                label={t("teach.media.daysLeft", { count: r.daysLeft ?? 0 })}
              />
            ),
          },
        ] as ModernTableColumn<AssetRow>[])
      : []),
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
              {/* Rác vẫn tính vào quota, nên khi thùng rác có tệp thì câu này
                  phải nói ra — đó thường là lý do "sao tôi hết chỗ?". */}
              {trashedBytes > 0
                ? t("teach.media.storageWithTrash", {
                    used: formatBytes(usedBytes),
                    cap: formatBytes(capBytes),
                    trashed: formatBytes(trashedBytes),
                  })
                : t("teach.media.storageUsed", {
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

      {indexIncomplete && filters.unusedOnly ? (
        <ModernAlert severity="info" sx={{ mb: 2 }}>
          {t("teach.media.indexIncomplete")}
        </ModernAlert>
      ) : null}

      <MediaUploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => void load()}
        remainingBytes={Math.max(0, capBytes - usedBytes)}
        isAdmin={isAdmin}
      />

      <ModernTabs<Tab>
        value={tab}
        onChange={switchTab}
        ariaLabel={t("teach.media.tabsAria")}
        sx={{ mb: 2 }}
        items={[
          { value: "active", label: t("teach.media.tabActive") },
          {
            value: "trash",
            label: (
              <Stack component="span" direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                <span>{t("teach.media.tabTrash")}</span>
                <Box
                  component="span"
                  sx={{
                    px: 0.75,
                    py: 0.125,
                    fontSize: "var(--lh-text-xs)",
                    fontWeight: 600,
                    lineHeight: 1,
                    borderRadius: "10px",
                    bgcolor: trashedCount > 0 ? "error.main" : "success.main",
                    color: trashedCount > 0 ? "error.contrastText" : "success.contrastText",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {trashedCount}
                </Box>
              </Stack>
            ),
          },
        ]}
      />

      <ModernPanel
        title={isTrash ? t("teach.media.trashTitle") : t("teach.media.listTitle")}
        count={total || undefined}
        toolbar={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
            sx={{ alignItems: "center" }}
          >
            {isTrash ? null : (
              <ModernButton buttonVariant="primary" onClick={() => setUploadOpen(true)}>
                {t("teach.media.uploadCta")}
              </ModernButton>
            )}
            <ModernTextField
              size="small"
              kind="search"
              // Nhãn ẩn: hàng công cụ này cố ý không có nhãn nhìn thấy, nhưng
              // `placeholder` KHÔNG phải tên khả truy cập — nó biến mất khi gõ.
              aria-label={t("teach.media.search")}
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
            <ModernFilter
              config={filterConfig}
              value={filters}
              onApply={(next) => {
                setPage(1);
                setFilters(next);
              }}
            />
          </Stack>
        }
        bodyPadding={false}
      >
        <Stack
          direction="row"
          spacing={1.5}
          sx={{
            alignItems: "center",
            px: { xs: 2, sm: 2.5 },
            py: 1,
            borderBottom: "1px solid",
            borderColor: "divider",
            minHeight: 48,
          }}
        >
          <FormControlLabel
            sx={{ mr: 0 }}
            control={
              <Checkbox
                size="small"
                checked={allOnPageSelected}
                indeterminate={someOnPageSelected && !allOnPageSelected}
                onChange={toggleAll}
                disabled={rows.length === 0}
                slotProps={{ input: { "aria-label": t("teach.media.selectAll") } }}
              />
            }
            label={
              selectedIds.size > 0
                ? t("teach.media.bulkSelected", { count: selectedIds.size })
                : t("teach.media.selectAll")
            }
          />
          {selectedIds.size > 0 ? (
            <>
              {isTrash ? (
                <Button
                  size="small"
                  onClick={() => void doBulkRestore()}
                  disabled={bulkBusy}
                  loading={bulkBusy}
                >
                  {t("teach.media.restoreCta")}
                </Button>
              ) : null}
              <Button
                color="error"
                size="small"
                onClick={() => setBulkOpen(true)}
                disabled={bulkBusy}
              >
                {isTrash ? t("teach.media.permanentCta") : t("teach.media.bulkTrashCta")}
              </Button>
              <Button size="small" onClick={() => setSelectedIds(new Set())} disabled={bulkBusy}>
                {t("teach.media.bulkClear")}
              </Button>
            </>
          ) : null}
        </Stack>
        <ModernTable<AssetRow>
          columns={columns}
          data={rows}
          rowKey="id"
          paginated={false}
          loading={loading}
          emptyMessage={isTrash ? t("teach.media.trashEmpty") : t("teach.media.empty")}
          onRowClick={openDrawer}
          flush
          sx={{
            // Fixed layout so the name column absorbs leftover width and wraps
            // instead of expanding the table past the panel.
            "& .MuiTable-root": { tableLayout: "fixed", width: "100%" },
          }}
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

      <ModernFormDrawer
        open={!!selected}
        onClose={closeDrawer}
        title={t("teach.media.drawerTitle")}
        footer={
          selected ? (
            <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between" }}>
              <Button
                color="error"
                onClick={() => setDeleteOpen(true)}
                disabled={busy || (!isTrash && deleteBlockedForTeacher)}
              >
                {isTrash ? t("teach.media.permanentCta") : t("teach.media.trashCta")}
              </Button>
              <Stack direction="row" spacing={1}>
                {/* Trong thùng rác chỉ còn hai lối ra: cứu nó, hoặc xoá hẳn.
                    Sửa mô tả / thay tệp ở đó là vô nghĩa. */}
                {isTrash ? (
                  <ModernButton
                    buttonVariant="primary"
                    onClick={() => void doRestore()}
                    loading={busy}
                  >
                    {t("teach.media.restoreCta")}
                  </ModernButton>
                ) : (
                  <>
                    {canReplace ? (
                      <ModernButton
                        buttonVariant="secondary"
                        onClick={() => setReplaceSourceOpen(true)}
                      >
                        {t("teach.media.replaceCta")}
                      </ModernButton>
                    ) : null}
                    <ModernButton buttonVariant="primary" onClick={saveMeta} loading={savingMeta}>
                      {t("teach.media.save")}
                    </ModernButton>
                  </>
                )}
              </Stack>
            </Stack>
          ) : null
        }
      >
        {selected ? (
          <>
            <Box
              sx={{
                position: "sticky",
                top: -8,
                zIndex: 10,
                bgcolor: "background.paper",
                pb: 1.5,
                pt: 0.5,
              }}
            >
              <MediaPreview asset={selected} />
            </Box>
            {deleteBlockedForTeacher ? (
              <ModernAlert severity="info">
                {t("teach.media.deleteBlocked", { count: displayedUsedCount })}
              </ModernAlert>
            ) : null}
            {meta.formError ? (
              <ModernAlert severity="error" onClose={meta.reset} {...meta.formErrorProps}>
                {meta.formError}
              </ModernAlert>
            ) : null}
            <Box>
              {/* Đ-7: nhãn đi qua prop `label` + labelPlacement="above" nên nó
                  thật sự nối với ô bằng htmlFor. CỐ Ý không truyền `id` riêng —
                  `meta.fieldProps("name")` đã cấp id, và đè nó sẽ phá
                  focus/scroll tới ô sai của tầng 1 báo lỗi (D-317/318). */}
              <ModernTextField
                label={t("teach.media.fieldName")}
                labelPlacement="above"
                value={editName}
                {...meta.fieldProps("name")}
                onChange={(e) => {
                  const next = e.target.value;
                  setEditName(next);
                  // Reward early, punish late: re-check only a box already red.
                  if (!meta.fieldErrors.name) return;
                  const message = metaNameError(next);
                  if (message) meta.setFieldError("name", message);
                  else meta.clearField("name");
                }}
                fullWidth
              />
            </Box>
            <Box>
              <ModernTextField
                label={t("teach.media.fieldDescription")}
                labelPlacement="above"
                value={editDescription}
                {...meta.fieldProps("description")}
                onChange={(e) => {
                  const next = e.target.value;
                  setEditDescription(next);
                  if (meta.fieldErrors.description) meta.clearField("description");
                }}
                fullWidth
                multiline
                minRows={2}
              />
            </Box>
            <Box>
              {/* Ô này KHÔNG đi qua fieldProps (nó readOnly, không tham gia luật
                  lỗi form) nên phải tự mang `id` để nhãn nối được. */}
              <ModernTextField
                id="media-field-url"
                label={t("teach.media.fieldUrl")}
                labelPlacement="above"
                value={selected.url ?? ""}
                fullWidth
                placeholder={t("teach.media.fieldUrlEmpty")}
                slotProps={{
                  input: {
                    readOnly: true,
                    endAdornment: selected.url ? (
                      <InputAdornment position="end">
                        <ModernCopyButton value={selected.url} size="small" />
                      </InputAdornment>
                    ) : undefined,
                  },
                }}
              />
            </Box>
            {/* Transcript belongs to the FILE (D-251), so it is edited here once and
                every question/lesson reusing the clip picks it up. Audio only. */}
            {selected.kind === "AUDIO" ? (
              <Box sx={{ mt: 1.5 }}>
                {/* Transcript tự động (D-394). Miễn phí mọi gói — CỐ Ý không có ổ khoá
                    theo bậc thuê bao ở đây, giống transcript gõ tay của D-251. */}
                <ModernTextField
                  label={t("teach.media.transcript")}
                  labelPlacement="above"
                  headerAction={
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      {asrStatus === "DONE" ? (
                        <Typography
                          variant="caption"
                          color="success.main"
                          sx={{ display: "flex", alignItems: "center", gap: 0.5, fontWeight: 500 }}
                        >
                          <CheckIcon size={14} />
                          {t("teach.media.asrDone")}
                        </Typography>
                      ) : null}
                      <ModernButton
                        buttonVariant="secondary"
                        size="small"
                        startIcon={<SparkleIcon size={14} />}
                        loading={asrBusy || asrRunningNow}
                        disabled={asrRunningNow}
                        onClick={() => void startAsr(false)}
                        data-testid="asr-generate"
                        sx={{
                          py: 0.35,
                          px: 1.25,
                          minHeight: 28,
                          fontSize: "var(--lh-text-sm)",
                          fontWeight: 600,
                        }}
                      >
                        {asrStatus === "RUNNING"
                          ? t("teach.media.asrRunning")
                          : asrStatus === "PENDING"
                            ? t("teach.media.asrQueued")
                            : t("teach.media.asrButton")}
                      </ModernButton>
                    </Stack>
                  }
                  value={editTranscript}
                  {...meta.fieldProps("transcript")}
                  onChange={(e) => {
                    setEditTranscript(e.target.value.slice(0, TRANSCRIPT_MAX_LEN));
                    if (meta.fieldErrors.transcript) meta.clearField("transcript");
                  }}
                  fullWidth
                  multiline
                  minRows={4}
                  maxRows={10}
                  sx={(theme) => ({
                    "& textarea": {
                      ...hoverScrollbarSx(theme),
                    },
                    "&:hover textarea": {
                      scrollbarColor: `${(theme.vars ?? theme).palette.divider} transparent`,
                      "&::-webkit-scrollbar-thumb": {
                        backgroundColor: (theme.vars ?? theme).palette.divider,
                      },
                    },
                  })}
                />
                <Box sx={{ mt: 1.5 }}>
                  <ModernAlert severity="info">{t("teach.media.asrHint")}</ModernAlert>
                </Box>
                {/* Tầng 2 của luật báo lỗi 3 tầng: nghiệp vụ ⇒ banner tại chỗ. */}
                {/* `id` chứ không phải `data-testid`: `ModernAlert` cố ý chỉ nhận một
                    tập prop đóng, và `id` là prop nó đã có sẵn cho việc định vị
                    (`useFormErrors` cuộn tới banner tầng 2 bằng chính id này). */}
                {asrStatus === "FAILED" || asrError ? (
                  <Box sx={{ mt: 1 }}>
                    <ModernAlert severity="error" id="asr-error">
                      {asrMessage(asrError ?? "ASR_UNKNOWN")}
                    </ModernAlert>
                  </Box>
                ) : null}
              </Box>
            ) : null}
            <DrawerSection title={t("teach.media.usedByTitle")}>
              {usage === null ? null : usage.length === 0 && usageHidden === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  {t("teach.media.usedByEmpty")}
                </Typography>
              ) : (
                <Stack spacing={0.75}>
                  {usage.map((u, i) => {
                    // `labelKey` cho ref không mang dữ liệu người dùng (ảnh đại
                    // diện): server không biết locale nên gửi key, không gửi câu.
                    // Ref ngân hàng thì thêm tiền tố, vì một đoạn prompt trần
                    // không nói được nó là bài học hay câu hỏi ngân hàng.
                    const text = u.labelKey
                      ? t(u.labelKey)
                      : u.kind === "bank"
                        ? `${t("teach.media.usageBank")}: ${u.label}`
                        : u.label;
                    const href = usageHref(u);
                    return href ? (
                      <MuiLink
                        key={`${u.kind}-${i}`}
                        component={NextLink}
                        href={href}
                        variant="body2"
                      >
                        {text}
                      </MuiLink>
                    ) : (
                      <Typography key={`${u.kind}-${i}`} variant="body2">
                        {text}
                      </Typography>
                    );
                  })}
                  {/* Nơi người này không được xem vẫn phải hiện ra như một con số:
                      danh sách rỗng mà nút xoá bị khoá là một câu đố, không phải
                      một lời giải thích. */}
                  {usageHidden > 0 ? (
                    <Typography variant="body2" color="text.secondary">
                      {t("teach.media.usageOthers", { count: usageHidden })}
                    </Typography>
                  ) : null}
                </Stack>
              )}
            </DrawerSection>
          </>
        ) : null}
      </ModernFormDrawer>

      {/* Delete confirm. Force copy for an admin deleting an in-use file; the
          image copy warns that content usage can't be verified. */}
      {/* Ghi đè transcript đang có là hành động KHÔNG hoàn tác được, nên nó phải đi qua
          một bước xác nhận riêng chứ không nằm chung với cú bấm đầu tiên (D-394). */}
      <ModernDialog
        open={asrConfirmOpen}
        onClose={() => setAsrConfirmOpen(false)}
        maxWidth="xs"
        title={t("teach.media.asrOverwriteTitle")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setAsrConfirmOpen(false)}>
              {t("teach.media.asrCancel")}
            </ModernButton>
            <ModernButton
              buttonVariant="danger"
              loading={asrBusy}
              onClick={() => void startAsr(true)}
              data-testid="asr-overwrite-confirm"
            >
              {t("teach.media.asrOverwriteConfirm")}
            </ModernButton>
          </>
        }
      >
        <Typography variant="body2">{t("teach.media.asrOverwriteBody")}</Typography>
      </ModernDialog>

      <ModernDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        maxWidth="xs"
        title={
          isTrash ? t("teach.media.permanentConfirmTitle") : t("teach.media.trashConfirmTitle")
        }
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              onClick={() => setDeleteOpen(false)}
              disabled={busy}
            >
              {t("common.cancel")}
            </ModernButton>
            <Button
              variant="contained"
              color="error"
              onClick={doDelete}
              disabled={busy}
              startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {t("common.delete")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">
          {isTrash
            ? t("teach.media.permanentConfirmBody")
            : isAdmin && selectedInUse
              ? t("teach.media.forceDeleteBody", { count: displayedUsedCount })
              : // Theo CỜ chứ không theo loại tệp: câu "không kiểm tra được" chỉ
                // đúng khi thật sự chưa soi hết mọi nơi.
                !selected?.usageComplete
                ? t("teach.media.trashImageUnknown")
                : t("teach.media.trashConfirmBody")}
        </Typography>
      </ModernDialog>

      {selected && canReplace ? (
        <MediaSourceDialog
          open={replaceSourceOpen}
          onClose={() => setReplaceSourceOpen(false)}
          onSelect={onReplacePicked}
          mediaType={selected.kind === "VIDEO" ? "video" : "audio"}
          courseId={selected.courseId ?? undefined}
        />
      ) : null}

      {/* Replace confirmation, step 1 of 2: consequences + affected lessons. */}
      <ModernDialog
        open={replaceStep === 1}
        onClose={() => setReplaceStep(0)}
        maxWidth="sm"
        // Đếm CẢ nơi bị ẩn: thay tệp tráo nội dung ở MỌI nơi đang dùng, kể cả nơi
        // người này không được xem — cảnh báo chỉ đếm phần liệt kê được sẽ nói
        // "0 bài học" trong khi vẫn sắp đổi nội dung của khoá học khác.
        title={t("teach.media.replaceWarn1Title", { count: (usage?.length ?? 0) + usageHidden })}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setReplaceStep(0)}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton buttonVariant="primary" onClick={() => setReplaceStep(2)}>
              {t("teach.media.replaceContinue")}
            </ModernButton>
          </>
        }
      >
        <Stack spacing={1.5}>
          <Typography variant="body2">{t("teach.media.replaceWarn1Body")}</Typography>
          {usage && usage.length > 0 ? (
            <Stack spacing={0.5}>
              {usage.map((u, i) => (
                <Typography key={i} variant="body2" color="text.secondary">
                  • {u.label}
                </Typography>
              ))}
            </Stack>
          ) : null}
        </Stack>
      </ModernDialog>

      {/* Replace confirmation, step 2 of 2: final go/no-go before the POST. */}
      <ModernDialog
        open={replaceStep === 2}
        onClose={() => setReplaceStep(0)}
        maxWidth="xs"
        title={t("teach.media.replaceWarn2Title")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setReplaceStep(0)} disabled={busy}>
              {t("common.cancel")}
            </ModernButton>
            <Button
              variant="contained"
              color="error"
              onClick={confirmReplace}
              disabled={busy}
              startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {t("teach.media.replaceConfirm")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">{t("teach.media.replaceWarn2Body")}</Typography>
      </ModernDialog>

      {/* Bulk delete confirm. Reuses the per-asset DELETE loop (doBulkDelete). */}
      <ModernDialog
        open={bulkOpen}
        onClose={() => (bulkBusy ? undefined : setBulkOpen(false))}
        maxWidth="xs"
        title={
          isTrash
            ? t("teach.media.bulkPermanentConfirmTitle")
            : t("teach.media.bulkTrashConfirmTitle")
        }
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              onClick={() => setBulkOpen(false)}
              disabled={bulkBusy}
            >
              {t("common.cancel")}
            </ModernButton>
            <Button
              variant="contained"
              color="error"
              onClick={isTrash ? doBulkPermanentDelete : doBulkDelete}
              disabled={bulkBusy}
              startIcon={bulkBusy ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {t("common.delete")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">
          {isTrash
            ? t("teach.media.bulkPermanentConfirmBody", { count: selectedIds.size })
            : t("teach.media.bulkTrashConfirmBody", { count: selectedIds.size })}
        </Typography>
      </ModernDialog>
    </PageContainer>
  );
}

/** In-drawer preview: HLS video (never a new player — the shared attachHls),
 *  native audio, or the image itself. */
function MediaPreview({ asset }: { asset: AssetRow }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (asset.kind !== "VIDEO" || !v || !asset.url) return;
    let instance: Awaited<ReturnType<typeof attachHls>> | null = null;
    if (isHlsUrl(asset.url)) {
      void attachHls(v, asset.url).then((i) => {
        instance = i;
      });
    } else {
      v.src = asset.url;
    }
    return () => {
      instance?.destroy();
    };
  }, [asset.kind, asset.url]);

  const frame = {
    width: "100%",
    borderRadius: 2,
    bgcolor: "common.black",
    aspectRatio: "16 / 9",
    display: "block",
  } as const;

  if (asset.kind === "VIDEO") {
    return <Box component="video" ref={videoRef} controls sx={frame} />;
  }
  if (asset.kind === "AUDIO" && asset.url) {
    return <Box component="audio" src={asset.url} controls sx={{ width: "100%" }} />;
  }
  if (asset.kind === "IMAGE" && asset.url) {
    return (
      <Box
        component="img"
        src={asset.url}
        alt={asset.name}
        sx={{ width: "100%", borderRadius: 2, display: "block" }}
      />
    );
  }
  return null;
}
