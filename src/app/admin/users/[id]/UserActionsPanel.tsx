"use client";

import {
  Box,
  Button,
  CircularProgress,
  Divider,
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
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ModernLoadingOverlay from "@/components/ModernLoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import MarginRow from "@/components/MarginRow";
import ModernAppPage from "@/components/ModernAppPage";
import AdminEmptyState from "../../components/AdminEmptyState";
import TimeMargin, { timeMarginCellSx } from "../../components/TimeMargin";
import { adminTableSx, roleChipSx } from "@/app/admin/components/table-sx";
import {
  AlertIcon,
  BanIcon,
  CheckIcon,
  CrownIcon,
  ExternalLinkIcon,
  KeyIcon,
  LockIcon,
  LogOutIcon,
  PlusIcon,
  RotateRightIcon,
  SendIcon,
  SwapHorizontalIcon,
  TrashIcon,
} from "@/components/icons";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import type { Translator } from "@/i18n";
import { describeUserAgent } from "@/lib/user-agent";
import { authClient } from "@/lib/auth-client";
import { PLAN_KEYS } from "@/configs/features";
import { subscriptionPhase } from "@/lib/subscription-core";
import { formatDate } from "@/utils/format";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import GrantSeatsDialog from "../GrantSeatsDialog";
import { useAdminUserActions } from "../useAdminUserActions";
import TempPasswordDialog from "./TempPasswordDialog";

type Role = "admin" | "teacher" | "student";
export type UserDetailTab = "profile" | "plan" | "devices" | "audit";

/** Mirrors ADMIN_GRANT_MONTHS in @/lib/subscription (server-only, can't be imported here). */
const GRANT_MONTHS = [1, 3, 6, 12] as const;

/**
 * Client-side pre-check only — the server's `adminUpdateUserSchema.email()` stays
 * the authority. Deliberately loose: rejecting a valid-but-unusual address here
 * would block a save the server would have accepted.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getInitials(name: string, email: string): string {
  const trimmed = name.trim();
  if (trimmed) {
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return trimmed.slice(0, 2).toUpperCase();
  }
  return (email.trim()[0] || "U").toUpperCase();
}

function formatMonthYear(dateString: string): string {
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

export function formatIp(ip: string | null | undefined): string {
  if (!ip) return "—";
  const trimmed = ip.trim();
  if (!trimmed.includes(":")) return trimmed;

  const raw = trimmed.endsWith("/64") ? trimmed.slice(0, -3) : trimmed;
  if (raw === "::" || raw === "") return "::/64";

  let parts: string[];
  if (raw.includes("::")) {
    const [left, right] = raw.split("::");
    const leftParts = left ? left.split(":") : [];
    const rightParts = right ? right.split(":") : [];
    const missing = 8 - (leftParts.length + rightParts.length);
    const mid = Array.from({ length: Math.max(0, missing) }, () => "0");
    parts = [...leftParts, ...mid, ...rightParts];
  } else {
    parts = raw.split(":");
  }

  const normalized = parts.map((p) => {
    const hex = p.toLowerCase().replace(/^0+/, "");
    return hex.length === 0 ? "0" : hex;
  });

  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < normalized.length; i++) {
    if (normalized[i] === "0") {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      } else {
        curLen++;
      }
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  let compressed: string;
  if (bestLen > 0) {
    if (bestLen === normalized.length) {
      compressed = "::";
    } else {
      const left = normalized.slice(0, bestStart).join(":");
      const right = normalized.slice(bestStart + bestLen).join(":");
      compressed = `${left}::${right}`;
    }
  } else {
    compressed = normalized.join(":");
  }

  return `${compressed}/64`;
}

function formatLoginMethod(method: string | null | undefined, t: Translator): string {
  switch (method) {
    case "password":
      return t("admin.detail.methodPassword");
    case "google":
      return t("admin.detail.methodGoogle");
    case "magic-link":
      return t("admin.detail.methodMagicLink");
    case "email-verification":
      return t("admin.detail.methodEmailVerification");
    case "one-time-token":
      return t("admin.detail.methodOneTimeToken");
    default:
      return t("admin.detail.methodOther");
  }
}

interface PanelUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  tier: string;
  tierStartedAt: string | null;
  tierExpiresAt: string | null;
  bonusSeats: number;
  bonusSeatsExpiresAt: string | null;
  banned: boolean;
  banReason: string | null;
  emailVerified: boolean;
  createdAt: string;
  isDemo: boolean;
  hasGoogle?: boolean;
}

async function call(path: string, method: string, body?: unknown) {
  return apiFetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

export default function UserActionsPanel({
  user,
  sessions,
  audit,
  isSelf,
}: {
  user: PanelUser;
  sessions: { token: string; userAgent: string | null; createdAt: string }[];
  audit: { id: string; action: string; actorEmail: string; createdAt: string }[];
  isSelf: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const snackbar = useSnackbar();
  const { t, locale } = useTranslation();

  const tabParam = searchParams?.get("tab");
  const parsedTab: UserDetailTab =
    tabParam === "plan" || tabParam === "devices" || tabParam === "audit" ? tabParam : "profile";

  const [activeTab, setActiveTab] = useState<UserDetailTab>(parsedTab);

  useEffect(() => {
    setActiveTab(parsedTab);
  }, [parsedTab]);

  const handleTabChange = (nextTab: UserDetailTab) => {
    setActiveTab(nextTab);
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (nextTab === "profile") {
      params.delete("tab");
    } else {
      params.set("tab", nextTab);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  const tierSelectRef = useRef<HTMLInputElement | null>(null);
  const handleOpenPlanTab = () => {
    handleTabChange("plan");
    setTimeout(() => {
      const el = document.getElementById("admin-user-tier-select") || tierSelectRef.current;
      el?.focus();
    }, 50);
  };

  const {
    changeTier,
    sendReset,
    ban: runBan,
    unban,
    sendLoginWarning,
    revokeAll: runRevokeAll,
    setTempPassword,
    run,
    submit,
    busy,
    busyAction,
    setBusyAction,
    error: formError,
    resetError: reset,
  } = useAdminUserActions({ id: user.id, banned: user.banned, isSelf });

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [tier, setTier] = useState(user.tier);
  const [months, setMonths] = useState<number>(1);
  const [banDialog, setBanDialog] = useState(false);
  const [banReason, setBanReason] = useState("");
  const [impersonateDialog, setImpersonateDialog] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [seatsDialog, setSeatsDialog] = useState(false);
  const [warningDialog, setWarningDialog] = useState(false);
  const [revokeAllDialog, setRevokeAllDialog] = useState(false);
  const [tempPasswordDialog, setTempPasswordDialog] = useState(false);
  const [loginsData, setLoginsData] = useState<{
    stats: {
      deviceCount24h: number;
      ipCount24h: number;
      limit: number;
      tier: string;
      lastWarningAt: string | null;
    };
    items: Array<{
      id: string;
      userId: string;
      createdAt: string;
      ip: string | null;
      userAgent: string | null;
      method: string | null;
      deviceShort: string | null;
    }>;
  } | null>(null);
  const [loadingLogins, setLoadingLogins] = useState(false);
  const [loginsError, setLoginsError] = useState<string | null>(null);

  const loadLogins = useCallback(async () => {
    setLoadingLogins(true);
    setLoginsError(null);
    try {
      const res = await call(`/api/admin/users/${user.id}/logins`, "GET");
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.stats) {
          setLoginsData(json.data);
          setLoginsError(null);
          return;
        }
      }
      setLoginsError(t("admin.detail.loginsLoadError"));
    } catch {
      setLoginsError(t("admin.detail.loginsLoadError"));
    } finally {
      setLoadingLogins(false);
    }
  }, [user.id, t]);

  useEffect(() => {
    if (activeTab === "devices" && !loginsData && !loadingLogins && !loginsError) {
      void loadLogins();
    }
  }, [activeTab, loginsData, loadingLogins, loginsError, loadLogins]);

  const handleSendWarning = async () => {
    const ok = await sendLoginWarning();
    if (ok) {
      setWarningDialog(false);
      await loadLogins();
    }
  };

  const handleRevokeAll = async () => {
    const ok = await runRevokeAll();
    if (ok) {
      setRevokeAllDialog(false);
      await loadLogins();
      router.refresh();
    }
  };

  // The profile block keeps its OWN error state. Every action below calls
  // `run()`, which resets the shared hook — sharing it would silently wipe a red
  // email box the moment the admin pressed any other button. A distinct
  // `idPrefix` also keeps these ids clear of GrantSeatsDialog's, which mounts in
  // the same tree on the default "field" prefix.
  const profileErrors = useFormErrors({
    t,
    idPrefix: "profile",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.requestFailed"), system: t("admin.requestFailed") },
  });

  const validateProfile = () => {
    const fields: Record<string, string> = {};
    if (!name.trim()) fields.name = "errors.field.required";
    else if (name.trim().length > 120) fields.name = "errors.field.nameTooLong";
    if (!EMAIL_RE.test(email.trim())) fields.email = "errors.field.emailInvalid";
    if (Object.keys(fields).length === 0) return true;
    profileErrors.applyError({ success: false, error: "errors.validation", fields }, 400);
    return false;
  };

  const roleLabel = (r: Role) =>
    r === "admin"
      ? t("admin.roles.admin")
      : r === "teacher"
        ? t("admin.roles.teacher")
        : t("admin.roles.student");

  // Not routed through `run()`: profile errors belong to the profile hook, and
  // `run()` would reset the action hook instead.
  const saveProfile = async () => {
    if (!validateProfile()) return;
    setBusyAction("profile");
    try {
      const result = await profileErrors.submit(() =>
        call(`/api/admin/users/${user.id}`, "PATCH", {
          name: name.trim(),
          email: email.trim(),
        }),
      );
      if (result.ok) {
        snackbar.success(t("admin.detail.profileSaved"));
        router.refresh();
      }
    } finally {
      setBusyAction(null);
    }
  };

  // A paid tier must always carry an expiry, so it goes through its own endpoint
  // (grantTierByAdmin) rather than the profile PATCH.
  const saveTier = () => changeTier(tier, tier === "free" ? undefined : months);
  const isUserInGrace =
    mounted &&
    subscriptionPhase(
      user.tier,
      user.tierExpiresAt ? new Date(user.tierExpiresAt) : null,
      new Date(),
    ) === "grace";

  const setRole = (role: "teacher" | "student") =>
    run(
      `role:${role}`,
      () => call(`/api/admin/users/${user.id}/role`, "PATCH", { role }),
      t("admin.actions.roleChanged"),
    );

  const ban = async () => {
    const ok = await runBan(banReason);
    if (ok) {
      setBanDialog(false);
      setBanReason("");
    }
  };

  const revoke = (sessionToken: string) =>
    run(
      `revoke:${sessionToken}`,
      () => call(`/api/admin/users/${user.id}/sessions/revoke`, "POST", { sessionToken }),
      t("admin.detail.sessionRevoked"),
    );

  // Impersonation must set the caller's session cookie, so it runs client-side.
  // The server-side Better Auth after-hook records the audit row, so a direct
  // API call cannot skip it (R-13 / D-466).
  const impersonate = async () => {
    setBusyAction("impersonate");
    reset();
    try {
      const impersonationResult = await submit(async () => {
        const outcome = await authClient.admin.impersonateUser({ userId: user.id });
        const failure = outcome?.error;
        if (!failure) {
          return Response.json({ success: true, data: null }, { status: 200 });
        }
        const status = typeof failure.status === "number" ? failure.status : 400;
        return Response.json(
          { success: false, error: failure.message ?? "admin.requestFailed" },
          { status },
        );
      });
      if (!impersonationResult.ok) return;
      setImpersonateDialog(false);
      router.push("/courses");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  };

  const deleteUser = () =>
    run(
      "delete",
      () => call(`/api/admin/users/${user.id}`, "DELETE"),
      undefined,
      () => {
        setDeleteDialog(false);
        snackbar.success(t("admin.actions.deleted"));
        router.push("/admin/users");
      },
    );

  return (
    <ModernAppPage title={user.name}>
      <ModernLoadingOverlay open={busy} />

      {formError && !warningDialog && !revokeAllDialog ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset}>
          {formError}
        </ModernAlert>
      ) : null}

      {/* Template B Identity Strip */}
      <Box
        sx={{
          display: "flex",
          gap: 2,
          alignItems: "center",
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: "var(--lh-radius-md)",
          p: 2,
          mt: 2,
          flexWrap: { xs: "wrap", md: "nowrap" },
        }}
      >
        <Box
          sx={{
            width: 52,
            height: 52,
            borderRadius: "50%",
            bgcolor: "action.hover",
            color: "primary.main",
            display: "grid",
            placeItems: "center",
            fontWeight: 700,
            fontSize: "var(--lh-text-base)",
            flexShrink: 0,
          }}
        >
          {getInitials(user.name, user.email)}
        </Box>

        <Box sx={{ minWidth: 0, flex: "1 1 auto" }}>
          <Typography variant="body1" sx={{ fontWeight: 700, color: "text.primary" }}>
            {user.email}
          </Typography>
          <Box
            sx={{
              display: "flex",
              gap: 1,
              alignItems: "center",
              flexWrap: "wrap",
              mt: 0.5,
              fontSize: "var(--lh-text-xs)",
              color: "text.secondary",
            }}
          >
            <ModernChip label={roleLabel(user.role)} sx={roleChipSx} />
            {user.emailVerified ? (
              <ModernChip tone="success" label={t("admin.overview.emailVerified")} />
            ) : (
              <ModernChip tone="warning" label={t("admin.detail.unverified")} />
            )}
            {user.banned ? <ModernChip tone="error" label={t("admin.users.banned")} /> : null}
            {isSelf ? <ModernChip tone="neutral" label={t("admin.detail.self")} /> : null}
            {user.isDemo ? <ModernChip tone="neutral" label={t("admin.users.demoBadge")} /> : null}
            <Typography variant="caption" component="span" sx={{ color: "text.secondary" }}>
              {user.tierExpiresAt
                ? `${t(`admin.tiers.${user.tier}`)} · ${formatDate(user.tierExpiresAt, locale)}`
                : t(`admin.tiers.${user.tier}`)}
            </Typography>
            <Typography variant="caption" component="span" sx={{ color: "text.secondary" }}>
              {t("admin.detail.joined", { date: formatMonthYear(user.createdAt) })}
            </Typography>
          </Box>
        </Box>

        <Box
          sx={{
            ml: { xs: 0, md: "auto" },
            display: "flex",
            gap: 1,
            flexShrink: 0,
            flexWrap: "wrap",
          }}
        >
          <ModernButton
            buttonVariant="secondary"
            size="small"
            disabled={busy || isSelf || user.role === "admin"}
            onClick={() => setImpersonateDialog(true)}
            startIcon={<ExternalLinkIcon size={16} />}
          >
            {t("admin.actions.impersonate")}
          </ModernButton>
          <ModernButton
            buttonVariant="primary"
            size="small"
            disabled={busy}
            onClick={handleOpenPlanTab}
            startIcon={<CrownIcon size={16} />}
          >
            {t("admin.detail.changeTier")}
          </ModernButton>
        </Box>
      </Box>

      {/* Tabs list */}
      <Box
        role="tablist"
        aria-label={t("admin.detail.tabsAria")}
        sx={{
          display: "flex",
          gap: 0.5,
          borderBottom: "1px solid",
          borderColor: "divider",
          mt: 2.25,
          mb: 2,
          fontSize: "var(--lh-text-sm)",
        }}
      >
        {[
          { key: "profile", label: t("admin.detail.tabProfile") },
          { key: "plan", label: t("admin.detail.tabPlan") },
          { key: "devices", label: t("admin.detail.tabDevices", { count: sessions.length }) },
          { key: "audit", label: t("admin.detail.tabAudit", { count: audit.length }) },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Box
              component="button"
              type="button"
              role="tab"
              key={tab.key}
              id={`user-tab-${tab.key}`}
              aria-selected={isActive}
              aria-controls={`user-tabpanel-${tab.key}`}
              onClick={() => handleTabChange(tab.key as UserDetailTab)}
              sx={{
                background: "none",
                border: "none",
                cursor: "pointer",
                py: 1,
                px: 1.5,
                color: isActive ? "primary.main" : "text.secondary",
                fontWeight: isActive ? 700 : 500,
                borderBottom: "2px solid",
                borderColor: isActive ? "primary.main" : "transparent",
                mb: "-1px",
                fontFamily: "inherit",
                fontSize: "inherit",
                "&:hover": {
                  color: "text.primary",
                },
              }}
            >
              {tab.label}
            </Box>
          );
        })}
      </Box>

      {/* Tab Panels */}
      <Box
        role="tabpanel"
        id={`user-tabpanel-${activeTab}`}
        aria-labelledby={`user-tab-${activeTab}`}
      >
        {activeTab === "profile" && (
          <Box sx={{ mt: 1 }}>
            {profileErrors.formError ? (
              <ModernAlert severity="error" onClose={profileErrors.reset} sx={{ mb: 2 }}>
                {profileErrors.formError}
              </ModernAlert>
            ) : null}

            <MarginRow margin={t("admin.detail.name")}>
              <ModernTextField
                aria-label={t("admin.detail.name")}
                size="small"
                value={name}
                {...profileErrors.fieldProps("name")}
                onChange={(e) => {
                  const next = e.target.value;
                  setName(next);
                  if (!profileErrors.fieldErrors.name) return;
                  if (!next.trim()) profileErrors.setFieldError("name", "errors.field.required");
                  else if (next.trim().length > 120)
                    profileErrors.setFieldError("name", "errors.field.nameTooLong");
                  else profileErrors.clearField("name");
                }}
                required
                fullWidth
              />
            </MarginRow>

            <MarginRow margin={t("admin.detail.email")}>
              {(() => {
                const emailFieldProps = profileErrors.fieldProps("email");
                const isOtherAdmin = user.role === "admin" && !isSelf;
                return (
                  <ModernTextField
                    aria-label={t("admin.detail.email")}
                    size="small"
                    value={email}
                    disabled={busy || isOtherAdmin}
                    {...emailFieldProps}
                    helperText={
                      emailFieldProps.helperText ??
                      (isOtherAdmin ? t("admin.detail.adminEmailLocked") : undefined)
                    }
                    onChange={(e) => {
                      const next = e.target.value;
                      setEmail(next);
                      if (!profileErrors.fieldErrors.email) return;
                      if (!EMAIL_RE.test(next.trim()))
                        profileErrors.setFieldError("email", "errors.field.emailInvalid");
                      else profileErrors.clearField("email");
                    }}
                    required
                    fullWidth
                  />
                );
              })()}
            </MarginRow>

            <MarginRow margin="">
              <Box sx={{ py: 0.5 }}>
                <ModernButton
                  buttonVariant="primary"
                  onClick={saveProfile}
                  disabled={busy}
                  loading={busyAction === "profile"}
                  startIcon={<CheckIcon size={16} />}
                >
                  {t("admin.detail.saveProfile")}
                </ModernButton>
              </Box>
            </MarginRow>

            <MarginRow
              margin={t("admin.detail.role")}
              action={
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
                  <ModernButton
                    buttonVariant="secondary"
                    size="small"
                    disabled={busy || isSelf || user.role === "teacher"}
                    loading={busyAction === "role:teacher"}
                    startIcon={<SwapHorizontalIcon size={16} />}
                    onClick={() => setRole("teacher")}
                  >
                    {t("admin.actions.makeTeacher")}
                  </ModernButton>
                  <ModernButton
                    buttonVariant="secondary"
                    size="small"
                    disabled={busy || isSelf || user.role === "student"}
                    loading={busyAction === "role:student"}
                    startIcon={<SwapHorizontalIcon size={16} />}
                    onClick={() => setRole("student")}
                  >
                    {t("admin.actions.makeStudent")}
                  </ModernButton>
                </Stack>
              }
            >
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {roleLabel(user.role)}
              </Typography>
            </MarginRow>

            <MarginRow
              margin={t("admin.detail.password")}
              action={
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
                  <ModernButton
                    buttonVariant="secondary"
                    size="small"
                    disabled={busy || (!isSelf && user.role === "admin")}
                    loading={busyAction === "sendReset"}
                    startIcon={<LockIcon size={16} />}
                    onClick={sendReset}
                  >
                    {t("admin.actions.sendReset")}
                  </ModernButton>
                  {user.role !== "admin" ? (
                    <ModernButton
                      buttonVariant="secondary"
                      size="small"
                      disabled={busy}
                      loading={busyAction === "setTempPassword"}
                      startIcon={<KeyIcon size={16} />}
                      onClick={() => setTempPasswordDialog(true)}
                    >
                      {t("admin.actions.setTempPassword")}
                    </ModernButton>
                  ) : null}
                </Stack>
              }
            >
              <Typography variant="body2" color="text.secondary">
                {t("admin.detail.passwordHint")}
              </Typography>
            </MarginRow>
          </Box>
        )}

        {activeTab === "plan" && (
          <Box
            sx={{
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-md)",
              p: 2.25,
            }}
          >
            <Typography
              variant="h6"
              sx={{ mb: 0.5, fontSize: "var(--lh-text-base)", fontWeight: 700 }}
            >
              {t("admin.detail.subscription")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {t("admin.detail.subscriptionHint")}
            </Typography>

            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {user.tierExpiresAt
                ? t("admin.detail.currentPeriod", {
                    start: user.tierStartedAt ? formatDate(user.tierStartedAt, locale) : "—",
                    end: formatDate(user.tierExpiresAt, locale),
                  })
                : t("admin.detail.noPeriod")}
            </Typography>

            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <ModernTextField
                select
                label={t("admin.detail.tier")}
                value={tier}
                onChange={(e) => setTier(e.target.value)}
                fullWidth
                id="admin-user-tier-select"
                inputRef={tierSelectRef}
              >
                {PLAN_KEYS.map((k) => (
                  <MenuItem key={k} value={k}>
                    {t(`admin.tiers.${k}`)}
                  </MenuItem>
                ))}
              </ModernTextField>
              {tier !== "free" && (
                <ModernTextField
                  select
                  label={t("admin.detail.duration")}
                  value={months}
                  onChange={(e) => setMonths(Number(e.target.value))}
                  fullWidth
                  id="admin-user-duration-select"
                >
                  {GRANT_MONTHS.map((m) => (
                    <MenuItem key={m} value={m}>
                      {t("admin.detail.months", { n: m })}
                    </MenuItem>
                  ))}
                </ModernTextField>
              )}
            </Stack>
            {isUserInGrace && tier === user.tier && user.tierExpiresAt ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                {t("admin.detail.graceExtendHint", {
                  date: formatDate(user.tierExpiresAt, locale),
                })}
              </Typography>
            ) : null}
            <Box sx={{ mt: 2 }}>
              <ModernButton
                buttonVariant="primary"
                onClick={saveTier}
                disabled={busy}
                loading={busyAction === "tier"}
                startIcon={<CrownIcon size={16} />}
              >
                {t("admin.detail.saveTier")}
              </ModernButton>
            </Box>
            <Divider sx={{ my: 2 }} />
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              {user.bonusSeats > 0 && user.bonusSeatsExpiresAt
                ? t("admin.seats.current", {
                    count: user.bonusSeats,
                    date: formatDate(user.bonusSeatsExpiresAt, locale),
                  })
                : t("admin.seats.absoluteHelp")}
            </Typography>
            <ModernButton
              buttonVariant="secondary"
              size="small"
              disabled={busy}
              startIcon={<PlusIcon size={16} />}
              onClick={() => setSeatsDialog(true)}
            >
              {t("admin.seats.open")}
            </ModernButton>
          </Box>
        )}

        {activeTab === "devices" && (
          <Box
            sx={{
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-md)",
              p: 2.25,
            }}
          >
            {loginsData?.stats && loginsData.stats.deviceCount24h > loginsData.stats.limit ? (
              <Box
                sx={(theme) => {
                  const p = (theme.vars || theme).palette;
                  return {
                    border: "1px solid",
                    borderColor: "warning.light",
                    borderRadius: "var(--lh-radius-md)",
                    p: 2,
                    mb: 2.5,
                    bgcolor: `rgba(${p.warning.mainChannel} / 0.08)`,
                    display: "flex",
                    gap: 1.5,
                    alignItems: "center",
                    flexWrap: { xs: "wrap", md: "nowrap" },
                  };
                }}
              >
                <Box sx={{ color: "warning.main", display: "flex", flexShrink: 0 }}>
                  <AlertIcon size={24} />
                </Box>
                <Box sx={{ flex: { xs: "1 1 calc(100% - 40px)", md: 1 }, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ color: "text.primary" }}>
                    <Box component="strong" sx={{ color: "warning.dark" }}>
                      {t("admin.detail.deviceWarningSummary", {
                        deviceCount: loginsData.stats.deviceCount24h,
                        ipCount: loginsData.stats.ipCount24h,
                        limit: loginsData.stats.limit,
                        tier: t(`admin.tiers.${loginsData.stats.tier}`),
                      })}
                    </Box>
                    {user.role !== "admin" && (
                      <>
                        {" "}
                        {t("admin.detail.deviceWarningLastSent", {
                          time: loginsData.stats.lastWarningAt
                            ? formatDate(loginsData.stats.lastWarningAt, locale, { withTime: true })
                            : t("admin.detail.warningNeverSent"),
                        })}
                      </>
                    )}
                  </Typography>
                </Box>
                <Stack
                  direction="row"
                  sx={{ flexShrink: 0, ml: { xs: 5, md: "auto" }, flexWrap: "wrap", gap: 1 }}
                >
                  {user.role !== "admin" && (
                    <Button
                      variant="outlined"
                      size="small"
                      disabled={busy}
                      startIcon={<SendIcon size={16} />}
                      onClick={() => {
                        reset();
                        setWarningDialog(true);
                      }}
                    >
                      {t("admin.detail.sendWarning")}
                    </Button>
                  )}
                  <Button
                    variant="outlined"
                    color="error"
                    size="small"
                    disabled={busy || isSelf}
                    startIcon={<LogOutIcon size={16} />}
                    onClick={() => {
                      reset();
                      setRevokeAllDialog(true);
                    }}
                  >
                    {t("admin.detail.revokeAll")}
                  </Button>
                </Stack>
              </Box>
            ) : (
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 1,
                  mb: 2,
                  flexWrap: "wrap",
                }}
              >
                <Button
                  variant="outlined"
                  color="error"
                  size="small"
                  disabled={busy || isSelf}
                  startIcon={<LogOutIcon size={16} />}
                  onClick={() => {
                    reset();
                    setRevokeAllDialog(true);
                  }}
                >
                  {t("admin.detail.revokeAll")}
                </Button>
              </Box>
            )}

            {loginsError && (
              <ModernAlert severity="error" sx={{ mb: 2.5 }}>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 1,
                    flexWrap: "wrap",
                  }}
                >
                  <span>{loginsError}</span>
                  <Button
                    color="inherit"
                    size="small"
                    startIcon={<RotateRightIcon size={16} />}
                    onClick={() => void loadLogins()}
                  >
                    {t("admin.detail.retryLogins")}
                  </Button>
                </Box>
              </ModernAlert>
            )}

            <Box sx={{ mb: 3 }}>
              <Box sx={{ display: "flex", alignItems: "baseline", gap: 1, mb: 1.5 }}>
                <Typography variant="h6" sx={{ fontSize: "var(--lh-text-base)", fontWeight: 700 }}>
                  {t("admin.detail.loginHistoryTitle")}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 400 }}>
                  {t("admin.detail.loginHistorySubtitle")}
                </Typography>
              </Box>
              {loadingLogins && !loginsData ? (
                <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
                  <CircularProgress size={24} />
                </Box>
              ) : loginsError ? null : !loginsData?.items || loginsData.items.length === 0 ? (
                <AdminEmptyState message={t("admin.detail.noLoginEvents")} />
              ) : (
                <TableContainer
                  sx={{
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: "var(--lh-radius-md)",
                    overflowX: "auto",
                  }}
                >
                  <Table
                    size="small"
                    sx={{
                      ...adminTableSx,
                      minWidth: 640,
                    }}
                    aria-label={t("admin.detail.loginHistoryTitle")}
                  >
                    <TableHead>
                      <TableRow sx={{ bgcolor: "action.hover" }}>
                        <TableCell sx={{ ...timeMarginCellSx, fontWeight: 700, width: 140 }}>
                          {t("admin.detail.colTime")}
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700, width: 180 }}>
                          {t("admin.detail.colIp")}
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>
                          {t("admin.detail.colDevice")}
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700, width: 160 }}>
                          {t("admin.detail.colMethod")}
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {loginsData.items.map((item) => (
                        <TableRow key={item.id} hover>
                          <TableCell sx={timeMarginCellSx}>
                            <TimeMargin at={item.createdAt} />
                          </TableCell>
                          <TableCell sx={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                            {formatIp(item.ip)}
                          </TableCell>
                          <TableCell>
                            <Box
                              sx={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 0.5,
                                flexWrap: "wrap",
                              }}
                            >
                              <Typography variant="body2" component="span">
                                {describeUserAgent(item.userAgent)}
                              </Typography>
                              {item.deviceShort ? (
                                <Typography
                                  variant="body2"
                                  component="span"
                                  sx={{
                                    fontFamily: "var(--font-mono)",
                                    color: "text.secondary",
                                  }}
                                >
                                  · {item.deviceShort}
                                </Typography>
                              ) : null}
                            </Box>
                          </TableCell>
                          <TableCell>
                            <ModernChip
                              tone="neutral"
                              label={formatLoginMethod(item.method, t)}
                              size="small"
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>

            <Divider sx={{ my: 2.5 }} />

            <Typography
              variant="h6"
              sx={{ mb: 1.5, fontSize: "var(--lh-text-base)", fontWeight: 700 }}
            >
              {t("admin.detail.sessions")}
            </Typography>
            {sessions.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t("admin.detail.noSessions")}
              </Typography>
            ) : (
              <Stack spacing={1}>
                {sessions.map((s) => (
                  <Stack key={s.token} direction="row" sx={{ alignItems: "center", gap: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" noWrap>
                        {s.userAgent || "—"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {s.createdAt.slice(0, 10)}
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      color="error"
                      disabled={busy}
                      loading={busyAction === `revoke:${s.token}`}
                      startIcon={<LogOutIcon size={16} />}
                      onClick={() => revoke(s.token)}
                    >
                      {t("admin.detail.revoke")}
                    </Button>
                  </Stack>
                ))}
              </Stack>
            )}
          </Box>
        )}

        {activeTab === "audit" && (
          <Box
            sx={{
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-md)",
              p: 2.25,
            }}
          >
            <Typography
              variant="h6"
              sx={{ mb: 1.5, fontSize: "var(--lh-text-base)", fontWeight: 700 }}
            >
              {t("admin.detail.auditTitle")}
            </Typography>
            {audit.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t("admin.detail.noAudit")}
              </Typography>
            ) : (
              <Stack spacing={1}>
                {audit.map((a) => (
                  <Stack
                    key={a.id}
                    direction="row"
                    sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}
                  >
                    <ModernChip
                      tone="neutral"
                      label={a.action}
                      sx={{ fontFamily: "var(--font-mono)" }}
                    />
                    <Typography variant="body2" sx={{ flex: 1 }}>
                      {a.actorEmail}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {a.createdAt.replace("T", " ").slice(0, 16)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            )}
          </Box>
        )}
      </Box>

      {/* Danger Zone */}
      <Box
        sx={(theme) => {
          const p = (theme.vars || theme).palette;
          return {
            mt: 3,
            border: "1px solid",
            borderColor: "error.light",
            borderRadius: "var(--lh-radius-md)",
            p: 2,
            bgcolor: `rgba(${p.error.mainChannel} / 0.04)`,
            display: "flex",
            gap: 1.5,
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: { xs: "wrap", sm: "nowrap" },
          };
        }}
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={{ xs: 0.5, sm: 1.5 }}
          sx={{ minWidth: 0, alignItems: { xs: "flex-start", sm: "center" } }}
        >
          <Typography
            variant="body2"
            component="span"
            sx={{ fontWeight: 700, color: "error.main", whiteSpace: "nowrap" }}
          >
            {t("admin.detail.dangerZone")}
          </Typography>
          <Typography
            variant="body2"
            component="span"
            sx={{ color: "text.secondary", fontSize: "var(--lh-text-xs)" }}
          >
            {t("admin.detail.dangerZoneHint")}
          </Typography>
        </Stack>
        <Stack
          direction="row"
          spacing={1}
          sx={{ ml: { xs: 0, sm: "auto" }, flexShrink: 0, flexWrap: "wrap" }}
        >
          {user.banned ? (
            <Button
              variant="outlined"
              size="small"
              color="success"
              disabled={busy}
              loading={busyAction === "unban"}
              startIcon={<BanIcon size={16} />}
              onClick={unban}
            >
              {t("admin.actions.unban")}
            </Button>
          ) : (
            <Button
              variant="outlined"
              size="small"
              color="error"
              disabled={busy || isSelf}
              startIcon={<BanIcon size={16} />}
              onClick={() => setBanDialog(true)}
            >
              {t("admin.actions.ban")}
            </Button>
          )}
          <Button
            variant="outlined"
            size="small"
            color="error"
            disabled={busy || isSelf}
            startIcon={<TrashIcon size={16} />}
            onClick={() => setDeleteDialog(true)}
          >
            {t("admin.actions.deleteUser")}
          </Button>
        </Stack>
      </Box>

      {/* Ban confirm */}
      <ModernDialog
        open={banDialog}
        onClose={() => setBanDialog(false)}
        maxWidth="xs"
        title={t("admin.actions.confirmBanTitle")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setBanDialog(false)} disabled={busy}>
              {t("common.cancel")}
            </ModernButton>
            <Button
              variant="contained"
              color="warning"
              onClick={ban}
              disabled={busy}
              loading={busyAction === "ban"}
            >
              {t("admin.actions.ban")}
            </Button>
          </>
        }
      >
        <Typography variant="body2" sx={{ mb: 2 }}>
          {t("admin.actions.confirmBanBody")}
        </Typography>
        <ModernTextField
          label={t("admin.actions.banReason")}
          value={banReason}
          onChange={(e) => setBanReason(e.target.value)}
          fullWidth
          kind="textarea"
          minRows={2}
        />
      </ModernDialog>

      {/* Impersonate confirm */}
      <ModernDialog
        open={impersonateDialog}
        onClose={() => setImpersonateDialog(false)}
        maxWidth="xs"
        title={t("admin.actions.impersonateConfirmTitle")}
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              onClick={() => setImpersonateDialog(false)}
              disabled={busy}
            >
              {t("common.cancel")}
            </ModernButton>
            <ModernButton
              buttonVariant="primary"
              onClick={impersonate}
              disabled={busy}
              loading={busyAction === "impersonate"}
            >
              {t("admin.actions.confirm")}
            </ModernButton>
          </>
        }
      >
        <Typography variant="body2">{t("admin.actions.impersonateConfirmBody")}</Typography>
      </ModernDialog>

      {/* Delete user confirm */}
      <ModernDialog
        open={deleteDialog}
        onClose={() => setDeleteDialog(false)}
        maxWidth="xs"
        title={t("admin.actions.deleteUserConfirmTitle")}
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              onClick={() => setDeleteDialog(false)}
              disabled={busy}
            >
              {t("common.cancel")}
            </ModernButton>
            <Button
              variant="contained"
              color="error"
              onClick={deleteUser}
              disabled={busy}
              loading={busyAction === "delete"}
            >
              {t("admin.actions.deleteUser")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">{t("admin.actions.deleteUserConfirmBody")}</Typography>
      </ModernDialog>

      {/* Login warning confirm */}
      <ModernDialog
        open={warningDialog}
        onClose={() => {
          setWarningDialog(false);
          reset();
        }}
        maxWidth="xs"
        title={t("admin.detail.confirmWarningTitle")}
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              onClick={() => {
                setWarningDialog(false);
                reset();
              }}
              disabled={busy}
            >
              {t("common.cancel")}
            </ModernButton>
            <Button
              variant="contained"
              color="warning"
              onClick={handleSendWarning}
              disabled={busy}
              loading={busyAction === "loginWarning"}
            >
              {t("admin.detail.sendWarning")}
            </Button>
          </>
        }
      >
        {warningDialog && formError ? (
          <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset}>
            {formError}
          </ModernAlert>
        ) : null}
        <Typography variant="body2">{t("admin.detail.confirmWarningBody")}</Typography>
      </ModernDialog>

      {/* Revoke all sessions confirm */}
      <ModernDialog
        open={revokeAllDialog}
        onClose={() => {
          setRevokeAllDialog(false);
          reset();
        }}
        maxWidth="xs"
        title={t("admin.detail.confirmRevokeAllTitle")}
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              onClick={() => {
                setRevokeAllDialog(false);
                reset();
              }}
              disabled={busy}
            >
              {t("common.cancel")}
            </ModernButton>
            <Button
              variant="contained"
              color="error"
              onClick={handleRevokeAll}
              disabled={busy}
              loading={busyAction === "revokeAll"}
            >
              {t("admin.detail.confirmRevokeAllAction")}
            </Button>
          </>
        }
      >
        {revokeAllDialog && formError ? (
          <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset}>
            {formError}
          </ModernAlert>
        ) : null}
        <Typography variant="body2">{t("admin.detail.confirmRevokeAllBody")}</Typography>
      </ModernDialog>

      <GrantSeatsDialog
        open={seatsDialog}
        onClose={() => setSeatsDialog(false)}
        userId={user.id}
        email={user.email}
        currentBonusSeats={user.bonusSeats}
        currentExpiresAt={user.bonusSeatsExpiresAt}
      />

      <TempPasswordDialog
        open={tempPasswordDialog}
        user={{
          emailVerified: user.emailVerified,
          isDemo: user.isDemo,
          hasGoogle: Boolean(user.hasGoogle),
        }}
        onConfirm={async () => {
          const res = await setTempPassword();
          if (!res) setTempPasswordDialog(false);
          return res;
        }}
        onClose={() => setTempPasswordDialog(false)}
      />
    </ModernAppPage>
  );
}
