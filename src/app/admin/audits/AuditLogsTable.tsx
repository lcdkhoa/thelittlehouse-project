"use client";

import { useState } from "react";
import {
  Box,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
import RowActionsMenu, { type RowAction } from "@/app/admin/components/RowActionsMenu";
import TimeMargin, { timeMarginCellSx } from "@/app/admin/components/TimeMargin";
import { adminTableSx } from "@/app/admin/components/table-sx";
import { EyeIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernPagination from "@/components/ModernPagination";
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
  loading = false,
  onClearFilters,
}: {
  logs: AuditLogRow[];
  page: number;
  total: number;
  pageSize: number;
  params: Record<string, string>;
  loading?: boolean;
  onClearFilters?: () => void;
}) {
  const { t, locale } = useTranslation();
  const [selected, setSelected] = useState<AuditLogRow | null>(null);

  if (logs.length === 0 && !loading) {
    return <AdminEmptyState message={t("admin.audits.empty")} onClearFilters={onClearFilters} />;
  }

  return (
    <>
      <Box>
        <Box
          sx={{
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--lh-radius-md)",
            overflow: "hidden",
            bgcolor: "background.paper",
          }}
        >
          <TableContainer>
            <Table size="small" sx={adminTableSx}>
              <TableHead>
                <TableRow>
                  <TableCell
                    sx={{
                      ...timeMarginCellSx,
                      display: { xs: "none", sm: "table-cell" },
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.audits.colCreatedAt")}
                  </TableCell>
                  <TableCell
                    sx={{
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.audits.colActor")}
                  </TableCell>
                  <TableCell
                    sx={{
                      display: { xs: "none", sm: "table-cell" },
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.audits.colResource")}
                  </TableCell>
                  <TableCell
                    sx={{
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.audits.colAction")}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                      width: "1%",
                    }}
                  />
                </TableRow>
              </TableHead>
              <TableBody>
                {logs.map((log) => {
                  const rowActions: RowAction[] = [
                    {
                      key: "view",
                      label: t("admin.audits.viewDetail"),
                      icon: <EyeIcon size={16} />,
                      onSelect: () => setSelected(log),
                    },
                  ];

                  return (
                    <TableRow
                      key={log.id}
                      hover
                      tabIndex={0}
                      onClick={() => setSelected(log)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelected(log);
                        }
                      }}
                      sx={{
                        cursor: "pointer",
                        "&:hover": { bgcolor: "action.hover" },
                      }}
                    >
                      <TableCell
                        sx={{ ...timeMarginCellSx, display: { xs: "none", sm: "table-cell" } }}
                      >
                        <TimeMargin at={log.createdAt} />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 700, color: "text.primary" }}>
                          {log.actorEmail}
                        </Typography>
                        <Box
                          data-testid={`audit-secondary-${log.id}`}
                          sx={{
                            display: { xs: "block", sm: "none" },
                            color: "text.secondary",
                            fontSize: "var(--lh-text-xs)",
                            mt: 0.25,
                            "& span": { textAlign: "left" },
                          }}
                        >
                          <TimeMargin at={log.createdAt} />
                        </Box>
                      </TableCell>
                      <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
                        <ModernChip
                          tone="neutral"
                          label={t(`admin.audits.resourceLabels.${log.resource}`)}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">
                          {t(`admin.audits.actionLabels.${actionLabelKey(log.action)}`)}
                        </Typography>
                      </TableCell>
                      <TableCell
                        align="right"
                        onClick={(e) => e.stopPropagation()}
                        sx={{ whiteSpace: "nowrap", width: "1%" }}
                      >
                        <RowActionsMenu
                          actions={rowActions}
                          viewLabel={t("admin.audits.viewDetail")}
                          rowLabel={log.actorEmail}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>

        <Box sx={{ mt: 1.5 }}>
          <ModernPagination
            page={page}
            total={total}
            pageSize={pageSize}
            basePath="/admin/audits"
            params={params}
          />
        </Box>
      </Box>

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
