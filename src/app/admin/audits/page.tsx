"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box, CircularProgress } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import AdminPageHeader from "@/app/admin/components/AdminPageHeader";
import ActiveFilterChips from "@/app/admin/components/ActiveFilterChips";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernSearchBar from "@/components/ModernSearchBar";
import { parsePageSize } from "@/components/ModernTable";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_RESOURCES,
  actionLabelKey,
} from "@/configs/admin-audit-actions";
import { apiFilterParams, type FilterValues } from "@/lib/filter-params";
import AuditLogsTable, { type AuditLogRow } from "./AuditLogsTable";

function AdminAuditsInner() {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Actor search stays outside the popup; action/resource/date live in filters.
  const [actor, setActor] = useState("");
  const [debouncedActor, setDebouncedActor] = useState("");
  const [filters, setFilters] = useState<FilterValues>({});

  useEffect(() => {
    const id = setTimeout(() => setDebouncedActor(actor.trim()), 350);
    return () => clearTimeout(id);
  }, [actor]);

  const pageSize = parsePageSize(searchParams.get("pageSize"));
  const currentPage = Math.max(1, Number(searchParams.get("page")) || 1);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("page", String(currentPage));
        params.set("pageSize", String(pageSize));
        if (debouncedActor) params.set("actor", debouncedActor);
        // Nhóm ngày nở thành `from`/`to` bên trong `apiFilterParams`.
        for (const [key, val] of Object.entries(apiFilterParams(filters, filterConfig))) {
          params.set(key, val);
        }

        const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("fetch failed");
        const json = await res.json();
        if (!active) return;
        if (!json.success) throw new Error(json.error || "fetch failed");
        setLogs(json.data.logs);
        setTotal(json.data.total);
      } catch (err: unknown) {
        if (!active || (err instanceof DOMException && err.name === "AbortError")) return;
        // Tầng 3 (D-321): một GET danh sách hỏng không thuộc ô nhập nào, nên nó
        // là lỗi hệ thống — toast, giống hệt `/admin/orders`. Banner trong trang
        // dành cho lỗi nghiệp vụ của một thao tác người dùng vừa làm.
        snackbar.error(t("errors.generic"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterConfig chỉ cần tên/kiểu nhóm
  }, [currentPage, pageSize, debouncedActor, filters, snackbar, t]);

  // When a filter changes, jump back to page 1 so results aren't hidden on a
  // now-out-of-range page.
  const filterSig = `${debouncedActor}|${JSON.stringify(filters)}`;
  const prevFilterSig = useRef(filterSig);
  useEffect(() => {
    if (prevFilterSig.current === filterSig) return;
    prevFilterSig.current = filterSig;
    const params = new URLSearchParams(window.location.search);
    if ((params.get("page") ?? "1") !== "1") {
      params.set("page", "1");
      router.replace(`/admin/audits?${params.toString()}`);
    }
  }, [filterSig, router]);

  const filterConfig: FilterGroup[] = [
    {
      name: "action",
      label: t("admin.audits.actionFilter"),
      type: "multiselect",
      searchable: true,
      options: ADMIN_AUDIT_ACTIONS.map((a) => ({
        value: a,
        label: t(`admin.audits.actionLabels.${actionLabelKey(a)}`),
      })),
    },
    {
      name: "resource",
      label: t("admin.audits.resourceFilter"),
      type: "multiselect",
      options: ADMIN_AUDIT_RESOURCES.map((r) => ({
        value: r,
        label: t(`admin.audits.resourceLabels.${r}`),
      })),
    },
    { name: "created", label: t("admin.audits.dateFilter"), type: "dateRange" },
  ];

  const hasFilters = Boolean(debouncedActor || Object.keys(filters).length > 0);

  // Params cho LINK phân trang (không phải cho API). Phải khai SAU `filterConfig`
  // — nó chạy ngay trong lúc render, đọc trước là `ReferenceError` (TDZ), khác
  // với các effect ở trên vốn chỉ chạy sau khi render xong.
  const tableParams: Record<string, string> = {
    ...apiFilterParams(filters, filterConfig),
    ...(debouncedActor ? { actor: debouncedActor } : {}),
  };

  return (
    <PageContainer tier="wide">
      <AdminPageHeader
        title={t("admin.audits.title")}
        count={total}
        description={t("admin.audits.subtitle")}
      />

      <Box
        sx={{
          mb: 2,
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          alignItems: { xs: "stretch", sm: "center" },
          gap: 1.5,
        }}
      >
        <ModernSearchBar
          id="admin-audits-search"
          aria-label={t("admin.audits.actorPlaceholder")}
          placeholder={t("admin.audits.actorPlaceholder")}
          value={actor}
          onChange={setActor}
          onClear={() => setActor("")}
        />
        <ModernFilter config={filterConfig} value={filters} onApply={setFilters} />
        <ActiveFilterChips config={filterConfig} value={filters} onApply={setFilters} />
      </Box>

      <AuditLogsTable
        logs={logs}
        page={currentPage}
        total={total}
        pageSize={pageSize}
        params={tableParams}
        loading={loading}
        onClearFilters={
          hasFilters
            ? () => {
                setActor("");
                setFilters({});
              }
            : undefined
        }
      />
    </PageContainer>
  );
}

export default function AdminAuditsPage() {
  return (
    <Suspense
      fallback={
        <PageContainer tier="wide">
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress />
          </Box>
        </PageContainer>
      }
    >
      <AdminAuditsInner />
    </Suspense>
  );
}
