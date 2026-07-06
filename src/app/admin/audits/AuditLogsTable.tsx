"use client";

import { useState } from "react";
import { Box, Chip, Stack, Typography } from "@mui/material";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate } from "@/utils/format";
import { actionLabelKey } from "@/configs/admin-audit-actions";

export interface AuditLogRow {
  id: string;
  actorEmail: string;
  resource: string;
  action: string;
  targetId: string | null;
  targetLabel: string | null;
  detail: unknown;
  createdAt: string;
}

export default function AuditLogsTable({
  logs,
  page,
  total,
  pageSize,
  params,
  loading,
}: {
  logs: AuditLogRow[];
  page: number;
  total: number;
  pageSize: number;
  params: Record<string, string>;
  loading?: boolean;
}) {
  const { t, locale } = useTranslation();
  const [selected, setSelected] = useState<AuditLogRow | null>(null);

  const columns: ModernTableColumn<AuditLogRow>[] = [
    {
      key: "createdAt",
      title: t("admin.audits.colCreatedAt"),
      width: "150px",
      renderFn: (row) => (
        <Typography
          variant="body2"
          sx={{ fontSize: "0.85rem", color: "text.secondary", whiteSpace: "nowrap" }}
        >
          {formatDate(row.createdAt, locale, { withTime: true })}
        </Typography>
      ),
    },
    { key: "actorEmail", title: t("admin.audits.colActor"), width: "24%" },
    {
      key: "resource",
      title: t("admin.audits.colResource"),
      width: "140px",
      renderFn: (row) => (
        <Chip
          size="small"
          variant="outlined"
          label={t(`admin.audits.resourceLabels.${row.resource}`)}
          sx={{ borderColor: "divider", color: "text.primary", fontWeight: 600 }}
        />
      ),
    },
    {
      key: "action",
      title: t("admin.audits.colAction"),
      width: "20%",
      renderFn: (row) => (
        <Typography variant="body2">
          {t(`admin.audits.actionLabels.${actionLabelKey(row.action)}`)}
        </Typography>
      ),
    },
  ];

  return (
    <>
      <ModernTable
        columns={columns}
        data={logs}
        rowKey="id"
        page={page}
        total={total}
        pageSize={pageSize}
        basePath="/admin/audits"
        params={params}
        loading={loading}
        emptyMessage={t("admin.audits.empty")}
        onRowClick={(row) => setSelected(row)}
      />

      <ModernDialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={t("admin.audits.detailTitle")}
        showClose
        maxWidth="sm"
      >
        {selected && (
          <Stack spacing={1.5}>
            <DetailRow
              label={t("admin.audits.colCreatedAt")}
              value={formatDate(selected.createdAt, locale, { withTime: true })}
            />
            <DetailRow label={t("admin.audits.colActor")} value={selected.actorEmail} />
            <DetailRow
              label={t("admin.audits.colResource")}
              value={t(`admin.audits.resourceLabels.${selected.resource}`)}
            />
            <DetailRow
              label={t("admin.audits.colAction")}
              value={t(`admin.audits.actionLabels.${actionLabelKey(selected.action)}`)}
            />
            <DetailRow
              label={t("admin.audits.colTarget")}
              value={selected.targetLabel ?? "—"}
              mono={selected.targetId ?? undefined}
            />

            <Box>
              <Typography
                variant="caption"
                sx={{ color: "text.secondary", fontWeight: 600, display: "block", mb: 0.5 }}
              >
                {t("admin.audits.colDetail")}
              </Typography>
              {selected.detail === null || selected.detail === undefined ? (
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {t("admin.audits.detailEmpty")}
                </Typography>
              ) : (
                <Box
                  component="pre"
                  sx={{
                    m: 0,
                    p: 1.5,
                    borderRadius: 1.5,
                    border: "1px solid",
                    borderColor: "divider",
                    backgroundColor: "action.hover",
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.78rem",
                    lineHeight: 1.6,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    overflowX: "auto",
                  }}
                >
                  {JSON.stringify(selected.detail, null, 2)}
                </Box>
              )}
            </Box>
          </Stack>
        )}
      </ModernDialog>
    </>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string; mono?: string }) {
  return (
    <Box>
      <Typography
        variant="caption"
        sx={{ color: "text.secondary", fontWeight: 600, display: "block", mb: 0.25 }}
      >
        {label}
      </Typography>
      <Typography variant="body2" sx={{ wordBreak: "break-word" }}>
        {value}
      </Typography>
      {mono && (
        <Typography
          variant="caption"
          sx={{ color: "text.secondary", fontFamily: "var(--font-mono)", wordBreak: "break-all" }}
        >
          {mono}
        </Typography>
      )}
    </Box>
  );
}
