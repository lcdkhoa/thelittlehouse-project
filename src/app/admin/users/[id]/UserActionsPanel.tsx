"use client";

import { Box, Button, Divider, MenuItem, Paper, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernButton from "@/components/ModernButton";
import ModernChip, { type ChipTone } from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";
import { PLAN_KEYS } from "@/configs/features";
import { formatDate } from "@/utils/format";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import GrantSeatsDialog from "../GrantSeatsDialog";

type Role = "admin" | "teacher" | "student";

/** Mirrors ADMIN_GRANT_MONTHS in @/lib/subscription (server-only, can't be imported here). */
const GRANT_MONTHS = [1, 3, 6, 12] as const;

/**
 * Client-side pre-check only — the server's `adminUpdateUserSchema.email()` stays
 * the authority. Deliberately loose: rejecting a valid-but-unusual address here
 * would block a save the server would have accepted.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function roleTone(role: Role): ChipTone {
  if (role === "admin") return "son";
  if (role === "teacher") return "brand";
  return "neutral";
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
  demoFirstLoginAt: string | null;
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
  const snackbar = useSnackbar();
  const { t, locale } = useTranslation();

  // WHICH action is running, not merely THAT one is (D-347/D5). Every button here
  // blocks while any request is in flight — but only the clicked one may spin, or
  // the spinner lies about what the server is doing. Session revoke is keyed per
  // row (`revoke:<token>`) so one row's spinner cannot appear on its neighbours.
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const busy = busyAction !== null;
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [tier, setTier] = useState(user.tier);
  const [months, setMonths] = useState<number>(1);
  const [banDialog, setBanDialog] = useState(false);
  const [banReason, setBanReason] = useState("");
  const [impersonateDialog, setImpersonateDialog] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [seatsDialog, setSeatsDialog] = useState(false);
  const { formError, submit, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.requestFailed"), system: t("admin.requestFailed") },
  });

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

  const run = async (
    action: string,
    fn: () => Promise<Response>,
    successMsg?: string,
    onSuccess?: () => void,
  ) => {
    setBusyAction(action);
    reset();
    try {
      const result = await submit(fn);
      if (result.ok) {
        onSuccess?.();
        if (successMsg) snackbar.success(successMsg);
        router.refresh();
      }
    } finally {
      setBusyAction(null);
    }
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
  const saveTier = () =>
    run(
      "tier",
      () =>
        call(`/api/admin/users/${user.id}/tier`, "PATCH", {
          tier,
          ...(tier === "free" ? {} : { months }),
        }),
      t("admin.detail.tierSaved"),
    );

  const setRole = (role: "teacher" | "student") =>
    run(
      `role:${role}`,
      () => call(`/api/admin/users/${user.id}/role`, "PATCH", { role }),
      t("admin.actions.roleChanged"),
    );

  const ban = () =>
    run(
      "ban",
      () =>
        call(`/api/admin/users/${user.id}/ban`, "POST", {
          reason: banReason.trim() || undefined,
        }),
      t("admin.actions.banned"),
      () => {
        setBanDialog(false);
        setBanReason("");
      },
    );

  const unban = () =>
    run(
      "unban",
      () => call(`/api/admin/users/${user.id}/ban`, "DELETE"),
      t("admin.actions.unbanned"),
    );

  const sendReset = () =>
    run(
      "sendReset",
      () => call(`/api/admin/users/${user.id}/reset-password`, "POST"),
      t("admin.actions.resetSent"),
    );

  const revoke = (sessionToken: string) =>
    run(
      `revoke:${sessionToken}`,
      () => call(`/api/admin/users/${user.id}/sessions/revoke`, "POST", { sessionToken }),
      t("admin.detail.sessionRevoked"),
    );

  // Impersonation must set the caller's session cookie, so it runs client-side.
  // Record the audit entry first (while we're still the admin), then swap.
  const impersonate = async () => {
    setBusyAction("impersonate");
    reset();
    try {
      const auditResult = await submit(() =>
        call("/api/admin/audit", "POST", {
          targetUserId: user.id,
          action: "impersonate.start",
        }),
      );
      if (!auditResult.ok) return;
      const impersonationResult = await submit(async () => {
        // `authClient` is created without `throw`, so @better-fetch/fetch
        // RESOLVES with `{ data, error }` on failure rather than rejecting
        // (dist/index.js:733-739). Awaiting it and moving on would navigate to
        // /courses on a failed impersonation with nothing shown — translate the
        // result into a real Response so the 3-tier model sees it.
        const outcome = await authClient.admin.impersonateUser({ userId: user.id });
        const failure = outcome?.error;
        if (!failure) {
          return Response.json({ success: true, data: null }, { status: 200 });
        }
        const status = typeof failure.status === "number" ? failure.status : 400;
        return Response.json(
          // Better Auth prose is written for the user — pass it through (§9b).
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
    <Box>
      <LoadingOverlay open={busy} />
      <ModernBreadcrumb
        items={[{ label: t("admin.nav.users"), href: "/admin/users" }, { label: user.name }]}
        sx={{ mb: 2 }}
      />

      <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, mb: 1, flexWrap: "wrap" }}>
        <Typography variant="h4">{user.name}</Typography>
        <ModernChip tone={roleTone(user.role)} label={roleLabel(user.role)} />
        {user.banned ? <ModernChip tone="warning" label={t("admin.users.banned")} /> : null}
        {isSelf ? <ModernChip tone="neutral" label={t("admin.detail.self")} /> : null}
        {user.isDemo ? <ModernChip tone="neutral" label={t("admin.users.demoBadge")} /> : null}
      </Stack>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ mb: user.isDemo && user.demoFirstLoginAt ? 0.5 : 3 }}
      >
        {user.email}
      </Typography>
      {user.isDemo && user.demoFirstLoginAt ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          {t("admin.demoAccounts.autoLockOn", {
            date: formatDate(
              new Date(new Date(user.demoFirstLoginAt).getTime() + 14 * 24 * 60 * 60 * 1000),
              locale,
            ),
          })}
        </Typography>
      ) : null}

      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset}>
          {formError}
        </ModernAlert>
      ) : null}

      {/* Profile */}
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2, mb: 2 }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          {t("admin.detail.profile")}
        </Typography>
        <Stack spacing={2}>
          {profileErrors.formError ? (
            <ModernAlert severity="error" onClose={profileErrors.reset}>
              {profileErrors.formError}
            </ModernAlert>
          ) : null}
          <ModernTextField
            label={t("admin.detail.name")}
            value={name}
            {...profileErrors.fieldProps("name")}
            onChange={(e) => {
              const next = e.target.value;
              setName(next);
              // Reward early, punish late: only re-validate a box already red.
              if (!profileErrors.fieldErrors.name) return;
              if (!next.trim()) profileErrors.setFieldError("name", "errors.field.required");
              else if (next.trim().length > 120)
                profileErrors.setFieldError("name", "errors.field.nameTooLong");
              else profileErrors.clearField("name");
            }}
            required
            fullWidth
          />
          <ModernTextField
            label={t("admin.detail.email")}
            value={email}
            {...profileErrors.fieldProps("email")}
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
          <Box>
            {/* Never disabled on invalid input — a greyed button hides WHICH box
                is wrong (spec §7.1). `busy` is a different thing: a request is
                genuinely in flight. */}
            <ModernButton
              buttonVariant="primary"
              onClick={saveProfile}
              disabled={busy}
              loading={busyAction === "profile"}
            >
              {t("admin.detail.saveProfile")}
            </ModernButton>
          </Box>
        </Stack>
      </Paper>

      {/* Subscription — a paid tier is always granted WITH an expiry (see
          grantTierByAdmin); the profile form above can no longer touch it. */}
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2, mb: 2 }}>
        <Typography variant="h6" sx={{ mb: 0.5 }}>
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
            >
              {GRANT_MONTHS.map((m) => (
                <MenuItem key={m} value={m}>
                  {t("admin.detail.months", { n: m })}
                </MenuItem>
              ))}
            </ModernTextField>
          )}
        </Stack>
        <Box sx={{ mt: 2 }}>
          <ModernButton
            buttonVariant="primary"
            onClick={saveTier}
            disabled={busy}
            loading={busyAction === "tier"}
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
          onClick={() => setSeatsDialog(true)}
        >
          {t("admin.seats.open")}
        </ModernButton>
      </Paper>

      {/* Actions */}
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2, mb: 2 }}>
        <Typography variant="h6" sx={{ mb: 0.5 }}>
          {t("admin.actions.role")}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: "wrap", gap: 1 }}>
          <ModernButton
            buttonVariant="secondary"
            size="small"
            disabled={busy || isSelf || user.role === "teacher"}
            loading={busyAction === "role:teacher"}
            onClick={() => setRole("teacher")}
          >
            {t("admin.actions.makeTeacher")}
          </ModernButton>
          <ModernButton
            buttonVariant="secondary"
            size="small"
            disabled={busy || isSelf || user.role === "student"}
            loading={busyAction === "role:student"}
            onClick={() => setRole("student")}
          >
            {t("admin.actions.makeStudent")}
          </ModernButton>
        </Stack>
        <Divider sx={{ mb: 2 }} />
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
          {user.banned ? (
            <Button
              variant="outlined"
              size="small"
              color="success"
              disabled={busy}
              loading={busyAction === "unban"}
              onClick={unban}
            >
              {t("admin.actions.unban")}
            </Button>
          ) : (
            <Button
              variant="outlined"
              size="small"
              color="warning"
              disabled={busy || isSelf}
              onClick={() => setBanDialog(true)}
            >
              {t("admin.actions.ban")}
            </Button>
          )}
          <ModernButton
            buttonVariant="secondary"
            size="small"
            disabled={busy}
            loading={busyAction === "sendReset"}
            onClick={sendReset}
          >
            {t("admin.actions.sendReset")}
          </ModernButton>
          <ModernButton
            buttonVariant="secondary"
            size="small"
            disabled={busy || isSelf || user.role === "admin"}
            onClick={() => setImpersonateDialog(true)}
          >
            {t("admin.actions.impersonate")}
          </ModernButton>
          <Button
            variant="outlined"
            size="small"
            color="error"
            disabled={busy || isSelf}
            onClick={() => setDeleteDialog(true)}
          >
            {t("admin.actions.deleteUser")}
          </Button>
        </Stack>
      </Paper>

      {/* Sessions */}
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2, mb: 2 }}>
        <Typography variant="h6" sx={{ mb: 1.5 }}>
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
                  onClick={() => revoke(s.token)}
                >
                  {t("admin.detail.revoke")}
                </Button>
              </Stack>
            ))}
          </Stack>
        )}
      </Paper>

      {/* Audit */}
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2 }}>
        <Typography variant="h6" sx={{ mb: 1.5 }}>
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
      </Paper>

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

      <GrantSeatsDialog
        open={seatsDialog}
        onClose={() => setSeatsDialog(false)}
        userId={user.id}
        email={user.email}
        currentBonusSeats={user.bonusSeats}
        currentExpiresAt={user.bonusSeatsExpiresAt}
      />
    </Box>
  );
}
