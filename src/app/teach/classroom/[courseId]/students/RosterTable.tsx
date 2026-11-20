"use client";

import {
  Avatar,
  Box,
  IconButton,
  LinearProgress,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernFilter from "@/components/ModernFilter";
import type { FilterGroup } from "@/components/ModernFilter/types";
import ModernPanel from "@/components/ModernPanel";
import ModernTable from "@/components/ModernTable";
import ModernSearchBar from "@/components/ModernSearchBar";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { UsersIcon, MoreVertIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { isBehind } from "@/lib/classroom-filters";
import type { FilterValues } from "@/lib/filter-params";
import RemoveStudentButton from "./RemoveStudentButton";
import ResetProgressDialog from "./ResetProgressDialog";
import StudentCodeCell from "./StudentCodeCell";
import TransferClassDialog, { type TransferTarget } from "./TransferClassDialog";

export interface RosterRow {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  currentLesson: string | null;
  completed: number;
  total: number;
  percent: number;
  avgPercent: number | null;
  missing: number;
  code: string | null;
}

/** Derived progress buckets — no DB column; OR-combined when multiple selected. */
const PROGRESS_PREDICATES: Record<string, (r: RosterRow) => boolean> = {
  notStarted: (r) => r.completed === 0,
  inProgress: (r) => r.completed > 0 && r.completed < r.total,
  // `total > 0` is required: a class with no lessons (0/0) is not "completed".
  completed: (r) => r.total > 0 && r.completed === r.total,
  hasMissing: (r) => r.missing > 0,
  behind: (r) => isBehind(r.percent),
};

/**
 * Roster of ONE class. Managed ACTIVE gets row actions (remove from class /
 * unenroll / reset). OPEN and ENDED are read-only — OPEN still lists learners
 * (admit happens in OpenLearnersPanel); gradebook emptiness is the gradebook tab.
 */
export default function RosterTable({
  courseId,
  courseTitle,
  rows,
  classId,
  classKind,
  classStatus,
  initialProgressFilter,
  transferTargets = [],
  classTitle = null,
  canEditCodes = false,
  codesNotice = null,
}: {
  courseId: string;
  courseTitle: string;
  rows: RosterRow[];
  classId: string | null;
  classKind: "OPEN" | "MANAGED";
  classStatus: "ACTIVE" | "ENDED";
  /** Mở sẵn bộ lọc tiến độ từ link `?filter=` (Tổng quan → Học sinh). */
  initialProgressFilter?: "behind" | "hasMissing";
  /** Other ACTIVE MANAGED classes of this course; empty hides "Move to class…". */
  transferTargets?: TransferTarget[];
  /** Title of the class being viewed, for the move confirmation text. */
  classTitle?: string | null;
  /** Owner/admin may edit Mã HS inline. */
  canEditCodes?: boolean;
  /** Banner rendered above the table (missing codes + "Tạo mã"). */
  codesNotice?: React.ReactNode;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<FilterValues>(
    initialProgressFilter ? { progress: [initialProgressFilter] } : {},
  );
  const [menu, setMenu] = useState<{ anchor: HTMLElement; row: RosterRow } | null>(null);
  const [resetTarget, setResetTarget] = useState<RosterRow | null>(null);
  const [unenrollTarget, setUnenrollTarget] = useState<RosterRow | null>(null);
  const [transferTarget, setTransferTarget] = useState<RosterRow | null>(null);
  const [removing, setRemoving] = useState(false);
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.class.requestFailed"), system: t("teach.class.requestFailed") },
  });

  const canAct = classKind === "MANAGED" && classStatus === "ACTIVE" && classId != null;

  const filterConfig: FilterGroup[] = [
    {
      name: "progress",
      label: t("teach.hub.roster.progressFilter"),
      type: "multiselect",
      closedSet: true,
      options: [
        { value: "notStarted", label: t("teach.hub.roster.progress.notStarted") },
        { value: "inProgress", label: t("teach.hub.roster.progress.inProgress") },
        { value: "completed", label: t("teach.hub.roster.progress.completed") },
        { value: "behind", label: t("teach.hub.roster.progress.behind") },
        { value: "hasMissing", label: t("teach.hub.roster.progress.hasMissing") },
      ],
    },
  ];

  const needle = q.trim().toLowerCase();
  const progress = filters.progress ?? [];
  const data = rows.filter((r) => {
    const matchText =
      !needle ||
      r.name.toLowerCase().includes(needle) ||
      r.email.toLowerCase().includes(needle) ||
      (r.code ?? "").toLowerCase().includes(needle);
    // Multiple buckets combine with OR — "not started OR completed".
    const matchProgress =
      progress.length === 0 || progress.some((key) => PROGRESS_PREDICATES[key]?.(r));
    return matchText && matchProgress;
  });

  const removeFromClass = async (row: RosterRow) => {
    if (!classId) return;
    setRemoving(true);
    try {
      const result = await submit(() =>
        apiFetch(`/api/classes/${classId}/members/${row.userId}`, { method: "DELETE" }),
      );
      if (result.ok) {
        snackbar.success(t("teach.class.removedFromClass"));
        setMenu(null);
        router.refresh();
      } else {
        // The banner lives above the table, so close the popup menu covering it.
        setMenu(null);
      }
    } finally {
      setRemoving(false);
    }
  };

  const columns: ModernTableColumn<RosterRow>[] = [
    ...(classKind === "MANAGED"
      ? ([
          {
            key: "code",
            title: t("teach.class.codes.column"),
            renderFn: (r: RosterRow) => (
              <StudentCodeCell
                classId={classId!}
                userId={r.userId}
                studentName={r.name}
                code={r.code}
                canEdit={canEditCodes}
              />
            ),
          },
        ] as ModernTableColumn<RosterRow>[])
      : []),
    {
      key: "student",
      title: t("teach.gradebook.student"),
      renderFn: (r) => (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.25 }}>
          <Avatar
            src={r.image ?? undefined}
            sx={{ width: 30, height: 30, fontSize: "var(--lh-text-sm)" }}
          >
            {r.name[0]?.toUpperCase()}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {r.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              {r.email}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      key: "current",
      title: t("teach.hub.roster.colCurrent"),
      renderFn: (r) => (
        <Typography variant="body2" color={r.currentLesson ? "text.primary" : "text.secondary"}>
          {r.currentLesson ?? t("teach.students.notStarted")}
        </Typography>
      ),
    },
    {
      key: "progress",
      title: t("teach.hub.roster.colProgress"),
      width: "190px",
      renderFn: (r) => (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <LinearProgress
            variant="determinate"
            value={r.percent}
            color={isBehind(r.percent) ? "warning" : "success"}
            sx={{ flex: 1, height: 6, borderRadius: 3 }}
          />
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ minWidth: 52, fontVariantNumeric: "tabular-nums" }}
          >
            {r.completed}/{r.total}
          </Typography>
        </Stack>
      ),
    },
    ...(classKind === "OPEN"
      ? []
      : ([
          {
            key: "avg",
            title: t("teach.hub.roster.colAvg"),
            align: "center" as const,
            renderFn: (r: RosterRow) =>
              r.avgPercent == null ? (
                <Typography variant="body2" color="text.disabled">
                  —
                </Typography>
              ) : (
                <Typography
                  variant="body2"
                  sx={{
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    color:
                      r.avgPercent >= 70
                        ? "success.main"
                        : r.avgPercent >= 50
                          ? "warning.main"
                          : "error.main",
                  }}
                >
                  {r.avgPercent}%
                </Typography>
              ),
          },
          {
            key: "missing",
            title: t("teach.hub.roster.colMissing"),
            align: "center" as const,
            renderFn: (r: RosterRow) =>
              r.missing > 0 ? (
                <ModernChip size="small" tone="warning" label={String(r.missing)} />
              ) : (
                <Typography variant="body2" color="text.disabled">
                  0
                </Typography>
              ),
          },
        ] as ModernTableColumn<RosterRow>[])),
    {
      key: "action",
      title: "",
      align: "right",
      renderFn: (r) => (
        <Stack
          direction="row"
          spacing={0.5}
          sx={{ justifyContent: "flex-end", alignItems: "center" }}
        >
          <ModernButton
            size="small"
            buttonVariant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              router.push(`/teach/classroom/${courseId}/students/${r.userId}`);
            }}
          >
            {t("teach.hub.roster.view")}
          </ModernButton>
          {canAct ? (
            <IconButton
              size="small"
              aria-label={t("teach.class.rowActions")}
              onClick={(e) => {
                e.stopPropagation();
                setMenu({ anchor: e.currentTarget, row: r });
              }}
            >
              <MoreVertIcon size={20} />
            </IconButton>
          ) : null}
        </Stack>
      ),
    },
  ];

  return (
    <>
      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      ) : null}
      <ModernPanel
        title={t("teach.hub.roster.title")}
        count={data.length}
        action={<ModernChip size="small" tone="neutral" label={t("teach.hub.roster.sortLowest")} />}
        toolbar={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
            sx={{ alignItems: "center" }}
          >
            <ModernSearchBar
              id="roster-search"
              aria-label={t("teach.hub.roster.search")}
              placeholder={t("teach.hub.roster.search")}
              value={q}
              onChange={setQ}
              onClear={() => setQ("")}
            />
            <ModernFilter config={filterConfig} value={filters} onApply={setFilters} />
          </Stack>
        }
        bodyPadding={false}
      >
        {codesNotice ? <Box sx={{ p: 2, pb: 0 }}>{codesNotice}</Box> : null}
        {classKind === "OPEN" && rows.length === 0 ? (
          <Box sx={{ p: 2 }}>
            <ModernEmptyState
              icon={<UsersIcon size={32} />}
              description={t("teach.class.openLearnersEmpty")}
            />
          </Box>
        ) : (
          <ModernTable
            columns={columns}
            data={data}
            rowKey="userId"
            paginated={false}
            emptyMessage={t("teach.hub.roster.empty")}
            onRowClick={(r) => router.push(`/teach/classroom/${courseId}/students/${r.userId}`)}
            flush
          />
        )}
      </ModernPanel>

      <Menu
        open={!!menu}
        anchorEl={menu?.anchor}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <MenuItem disabled={removing} onClick={() => menu && removeFromClass(menu.row)}>
          <ListItemText
            primary={t("teach.class.removeFromClass")}
            secondary={t("teach.class.removeFromClassHelp")}
          />
        </MenuItem>
        {transferTargets.length > 0 ? (
          <MenuItem
            onClick={() => {
              if (!menu) return;
              setTransferTarget(menu.row);
              setMenu(null);
            }}
          >
            <ListItemText
              primary={t("teach.class.transfer")}
              secondary={t("teach.class.transferHelp")}
            />
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() => {
            if (!menu) return;
            setUnenrollTarget(menu.row);
            setMenu(null);
          }}
          sx={{ color: "error.main" }}
        >
          <ListItemText
            primary={t("teach.students.remove")}
            secondary={t("teach.class.unenrollHelp")}
          />
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (!menu) return;
            setResetTarget(menu.row);
            setMenu(null);
          }}
        >
          <ListItemText primary={t("teach.class.resetProgress")} />
        </MenuItem>
      </Menu>

      {unenrollTarget ? (
        <RemoveStudentButton
          courseId={courseId}
          studentId={unenrollTarget.userId}
          studentName={unenrollTarget.name}
          courseTitle={courseTitle}
          hideTrigger
          open
          onOpenChange={(v) => {
            if (!v) setUnenrollTarget(null);
          }}
        />
      ) : null}

      {resetTarget && classId ? (
        <ResetProgressDialog
          open
          onClose={() => setResetTarget(null)}
          classId={classId}
          userId={resetTarget.userId}
          userName={resetTarget.name}
        />
      ) : null}

      {transferTarget ? (
        <TransferClassDialog
          open
          onClose={() => setTransferTarget(null)}
          userId={transferTarget.userId}
          userName={transferTarget.name}
          fromTitle={classTitle ?? ""}
          targets={transferTargets}
        />
      ) : null}
    </>
  );
}
