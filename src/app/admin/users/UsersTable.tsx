"use client";

import {
  Box,
  Button,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useEffect, useState } from "react";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
import RowActionsMenu, { type RowAction } from "@/app/admin/components/RowActionsMenu";
import TimeMargin, { timeMarginCellSx } from "@/app/admin/components/TimeMargin";
import { adminTableSx, roleChipSx } from "@/app/admin/components/table-sx";
import { BanIcon, CrownIcon, LockIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernButton from "@/components/ModernButton";
import ModernPagination from "@/components/ModernPagination";
import ModernTextField from "@/components/ModernTextField";
import { PLAN_KEYS } from "@/configs/features";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { bcp47 } from "@/utils/format";
import { useAdminUserActions } from "./useAdminUserActions";

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string | null;
  banned: boolean;
  emailVerified?: boolean;
  createdAt: string;
  tier: string;
  tierExpiresAt?: string | null;
  isDemo: boolean;
}

const GRANT_MONTHS = [1, 3, 6, 12] as const;

function formatDayMonth(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(bcp47(locale as "en" | "vi"), {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function useSafeSnackbar() {
  try {
    return useSnackbar();
  } catch {
    return {
      show: () => {},
      success: () => {},
      error: () => {},
      info: () => {},
      warning: () => {},
    };
  }
}

function normalizeTier(tier: string | null | undefined): "free" | "premium" | "ultra" {
  if (tier === "premium" || tier === "ultra") return tier;
  return "free";
}

function UserTableRow({
  user,
  isSelf,
  roleLabel,
  onRowClick,
}: {
  user: UserRow;
  isSelf: boolean;
  roleLabel: (role: string | null) => string;
  onRowClick: () => void;
}) {
  const { t, locale } = useTranslation();
  const snackbar = useSafeSnackbar();
  const { changeTier, sendReset, ban, unban, busy, busyAction, error, resetError } =
    useAdminUserActions({
      id: user.id,
      banned: user.banned,
      isSelf,
    });

  const [tierDialog, setTierDialog] = useState(false);
  const [selectedTier, setSelectedTier] = useState<"free" | "premium" | "ultra">(
    normalizeTier(user.tier),
  );
  const [months, setMonths] = useState<number>(1);

  const [banDialog, setBanDialog] = useState(false);
  const [banReason, setBanReason] = useState("");

  useEffect(() => {
    if (error && !tierDialog && !banDialog) {
      snackbar.error(error);
      resetError();
    }
  }, [error, tierDialog, banDialog, snackbar, resetError]);

  const actions: RowAction[] = [
    {
      key: "tier",
      label: t("admin.detail.saveTier"),
      icon: <CrownIcon size={16} />,
      onSelect: () => {
        if (busy) return;
        resetError();
        setSelectedTier(normalizeTier(user.tier));
        setTierDialog(true);
      },
    },
    {
      key: "reset",
      label: t("admin.actions.sendReset"),
      icon: <LockIcon size={16} />,
      onSelect: () => {
        if (busy) return;
        sendReset();
      },
    },
  ];

  if (!isSelf) {
    if (user.banned) {
      actions.push({
        key: "unban",
        label: t("admin.actions.unban"),
        icon: <BanIcon size={16} />,
        onSelect: () => {
          if (busy) return;
          unban();
        },
        danger: true,
      });
    } else {
      actions.push({
        key: "ban",
        label: t("admin.actions.ban"),
        icon: <BanIcon size={16} />,
        onSelect: () => {
          if (busy) return;
          resetError();
          setBanReason("");
          setBanDialog(true);
        },
        danger: true,
      });
    }
  }

  const handleCloseTierDialog = () => {
    resetError();
    setTierDialog(false);
  };

  const handleSaveTier = async () => {
    const ok = await changeTier(selectedTier, selectedTier === "free" ? undefined : months);
    if (ok) {
      resetError();
      setTierDialog(false);
    }
  };

  const handleCloseBanDialog = () => {
    resetError();
    setBanDialog(false);
  };

  const handleConfirmBan = async () => {
    const ok = await ban(banReason);
    if (ok) {
      resetError();
      setBanDialog(false);
      setBanReason("");
    }
  };

  return (
    <>
      <TableRow
        hover
        tabIndex={0}
        onClick={onRowClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onRowClick();
          }
        }}
        sx={{
          cursor: "pointer",
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <TableCell sx={{ ...timeMarginCellSx, display: { xs: "none", sm: "table-cell" } }}>
          <TimeMargin at={user.createdAt} />
        </TableCell>
        <TableCell>
          <Typography variant="body2" sx={{ fontWeight: 700, color: "text.primary" }}>
            {user.name}
          </Typography>
          <Typography
            variant="caption"
            sx={{ display: "block", color: "text.secondary", fontSize: "var(--lh-text-xs)" }}
          >
            {user.email}
          </Typography>
          <Box
            data-testid={`user-time-secondary-${user.id}`}
            sx={{
              display: { xs: "block", sm: "none" },
              color: "text.secondary",
              fontSize: "var(--lh-text-xs)",
              mt: 0.25,
              "& span": { textAlign: "left" },
            }}
          >
            <TimeMargin at={user.createdAt} />
          </Box>
        </TableCell>
        <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <ModernChip label={roleLabel(user.role)} sx={roleChipSx} />
            {user.isDemo ? <ModernChip tone="neutral" label={t("admin.users.demoBadge")} /> : null}
          </Stack>
        </TableCell>
        <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
          <Typography variant="body2" sx={{ color: "text.primary" }}>
            {user.tierExpiresAt
              ? `${t(`admin.tiers.${normalizeTier(user.tier)}`)} · ${t("admin.users.expiresAt", {
                  date: formatDayMonth(user.tierExpiresAt, locale),
                })}`
              : t(`admin.tiers.${normalizeTier(user.tier)}`)}
          </Typography>
        </TableCell>
        <TableCell sx={{ whiteSpace: "nowrap" }}>
          {user.banned ? (
            <ModernChip tone="error" label={t("admin.users.banned")} />
          ) : user.emailVerified === false ? (
            <ModernChip tone="warning" label={t("admin.detail.unverified")} />
          ) : (
            <ModernChip tone="success" label={t("admin.users.active")} />
          )}
        </TableCell>
        <TableCell
          align="right"
          onClick={(e) => e.stopPropagation()}
          sx={{ whiteSpace: "nowrap", width: "1%" }}
        >
          <RowActionsMenu
            actions={actions}
            viewHref={`/admin/users/${user.id}`}
            viewLabel={t("admin.users.viewDetail")}
            rowLabel={user.name || user.email}
          />
        </TableCell>
      </TableRow>

      {/* Tier Dialog */}
      <ModernDialog
        open={tierDialog}
        onClose={handleCloseTierDialog}
        maxWidth="xs"
        title={t("admin.detail.saveTier")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={handleCloseTierDialog} disabled={busy}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton
              buttonVariant="primary"
              onClick={handleSaveTier}
              disabled={busy}
              loading={busyAction === "tier"}
            >
              {t("admin.detail.saveTier")}
            </ModernButton>
          </>
        }
      >
        {error ? (
          <ModernAlert severity="error" sx={{ mb: 2 }} onClose={resetError}>
            {error}
          </ModernAlert>
        ) : null}
        <Stack spacing={2} sx={{ pt: 1 }}>
          <ModernTextField
            id={`tier-select-${user.id}`}
            select
            label={t("admin.detail.tier")}
            value={selectedTier}
            onChange={(e) => setSelectedTier(normalizeTier(e.target.value))}
            fullWidth
          >
            {PLAN_KEYS.map((k) => (
              <MenuItem key={k} value={k}>
                {t(`admin.tiers.${k}`)}
              </MenuItem>
            ))}
          </ModernTextField>
          {selectedTier !== "free" && (
            <ModernTextField
              id={`tier-months-select-${user.id}`}
              select
              label={t("admin.detail.duration")}
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              fullWidth
            >
              {GRANT_MONTHS.map((m) => (
                <MenuItem key={m} value={m}>
                  {t("admin.detail.months", { n: m })}
                </MenuItem>
              ))}
            </ModernTextField>
          )}
        </Stack>
      </ModernDialog>

      {/* Ban confirm Dialog */}
      <ModernDialog
        open={banDialog}
        onClose={handleCloseBanDialog}
        maxWidth="xs"
        title={t("admin.actions.confirmBanTitle")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={handleCloseBanDialog} disabled={busy}>
              {t("common.cancel")}
            </ModernButton>
            <Button
              variant="contained"
              color="warning"
              onClick={handleConfirmBan}
              disabled={busy}
              loading={busyAction === "ban"}
            >
              {t("admin.actions.ban")}
            </Button>
          </>
        }
      >
        {error ? (
          <ModernAlert severity="error" sx={{ mb: 2 }} onClose={resetError}>
            {error}
          </ModernAlert>
        ) : null}
        <Typography variant="body2" sx={{ mb: 2 }}>
          {t("admin.actions.confirmBanBody")}
        </Typography>
        <ModernTextField
          id={`ban-reason-${user.id}`}
          label={t("admin.actions.banReason")}
          value={banReason}
          onChange={(e) => setBanReason(e.target.value)}
          fullWidth
          kind="textarea"
          minRows={2}
        />
      </ModernDialog>
    </>
  );
}

export default function UsersTable({
  users,
  page,
  total,
  pageSize,
  q,
  role,
  status,
  filter = "",
  tier = "",
  currentUserId,
}: {
  users: UserRow[];
  page: number;
  total: number;
  pageSize: number;
  q: string;
  role: string;
  status: string;
  filter?: string;
  tier?: string;
  currentUserId?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const roleLabel = (r: string | null) =>
    r === "admin"
      ? t("admin.roles.admin")
      : r === "teacher"
        ? t("admin.roles.teacher")
        : t("admin.roles.student");

  const pageParams: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
    ...(tier ? { tier } : {}),
    ...(filter ? { filter } : {}),
  };

  const hasFilters = Boolean(q || role || status || tier || filter);

  if (users.length === 0) {
    return (
      <AdminEmptyState
        message={t("admin.users.empty")}
        onClearFilters={hasFilters ? () => router.push("/admin/users") : undefined}
      />
    );
  }

  return (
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
                  {t("admin.users.colCreatedAt")}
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
                  {t("admin.users.colName")}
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
                  {t("admin.users.colRole")}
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
                  {t("admin.users.colTier")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                    whiteSpace: "nowrap",
                  }}
                >
                  {t("admin.users.colStatus")}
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
              {users.map((u) => (
                <UserTableRow
                  key={u.id}
                  user={u}
                  isSelf={u.id === currentUserId}
                  roleLabel={roleLabel}
                  onRowClick={() => router.push(`/admin/users/${u.id}`)}
                />
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      <Box sx={{ mt: 1.5 }}>
        <ModernPagination
          page={page}
          total={total}
          pageSize={pageSize}
          basePath="/admin/users"
          params={pageParams}
        />
      </Box>
    </Box>
  );
}
