"use client";

import {
  Avatar,
  Badge,
  Box,
  CircularProgress,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme as useMuiTheme,
} from "@mui/material";
import { format as fmtDate } from "date-fns";
import { useRef, useState, useEffect } from "react";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernTextField from "@/components/ModernTextField";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import { UploadIcon, CheckCircleIcon, AlertIcon, CalendarIcon } from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { resolveFieldError } from "@/lib/resolve-field-error";
import { radius } from "@/styles/brand.config";

/**
 * Editable profile section on the /account page.
 * Handles: avatar (via ImagePickerDialog), name, date of birth, phone, gender.
 *
 * Identity lives on `email` (unique, normalized, verified) + the immutable `id`;
 * there is deliberately no username field (D-313).
 */
export default function ProfileSection() {
  const { t, locale } = useTranslation();
  const { user, refetchSession } = useAuth();
  const { planKey } = useEntitlements();
  const snackbar = useSnackbar();
  const muiTheme = useMuiTheme();

  const [form, setForm] = useState({
    name: user?.name ?? "",
    phone: user?.phone ?? "",
    dateOfBirth: user?.dateOfBirth ? user.dateOfBirth.split("T")[0] : "",
    gender: user?.gender ?? "",
  });
  const [avatarUrl, setAvatarUrl] = useState(user?.image ?? "");
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [errors, setErrors] = useState<Partial<typeof form>>({});
  const [isDirty, setIsDirty] = useState(false);
  // Guard for the user→form sync effect: flipping dirty→clean must NOT re-apply
  // a still-stale AuthContext user (that was the F5-required save bug).
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  // Sync form from session user when the session itself changes (login, refetch
  // after save/avatar). Do not depend on isDirty — clearing dirty after save
  // used to re-run this with the pre-refetch user and wipe the just-saved values.
  useEffect(() => {
    if (!user || isDirtyRef.current) return;
    setForm({
      name: user.name ?? "",
      phone: user.phone ?? "",
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.split("T")[0] : "",
      gender: user.gender ?? "",
    });
    setAvatarUrl(user.image ?? "");
  }, [user]);

  const handleFieldChange = (field: keyof typeof form, value: string) => {
    setIsDirty(true);
    setForm((f) => ({ ...f, [field]: value }));
    // Clear this field's inline error as soon as the user edits it.
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const initials = (user?.name ?? user?.email ?? "?")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  // Role chip tone. Tier identity is the avatar badge + band wash (same tokens
  // as HeaderAuth) — no standalone tier chip beside the name.
  const roleTone = user?.role === "admin" ? "son" : user?.role === "teacher" ? "brand" : "neutral";

  // Tier accent — same formula as HeaderAuth: premium = primary, ultra = warning
  // (straw), free = none. Band wash reuses the ring glow (`mainChannel / 0.55`).
  const paletteVars = (muiTheme.vars || muiTheme).palette;
  const tier =
    planKey === "premium" ? paletteVars.primary : planKey === "ultra" ? paletteVars.warning : null;
  const ring = tier ? { border: tier.main, glow: `rgba(${tier.mainChannel} / 0.55)` } : undefined;
  const planText = planKey === "premium" ? "PREM" : planKey === "ultra" ? "ULTRA" : null;
  const badgeColor = tier?.main ?? paletteVars.warning.main;
  const bandBackground = ring
    ? `linear-gradient(135deg, ${ring.glow} 0%, transparent 55%)`
    : "linear-gradient(135deg, var(--lh-selection-bg) 0%, transparent 55%)";

  const joinedDate = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  /**
   * Persist a picked image URL (Upload or URL via ImagePickerDialog) onto the
   * profile. The Upload tab posts to `/api/account/avatar` (face-crop); we still
   * PATCH + refetch so the session atom picks up the new image (D-315).
   */
  const handleAvatarPicked = async (image: { url: string }) => {
    setAvatarPickerOpen(false);
    setUploadingAvatar(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: image.url }),
      });
      const json = await res.json();
      if (json.success) {
        setAvatarUrl(image.url);
        // Must use useSession().refetch (via AuthContext), not getSession() —
        // getSession does not update the reactive atom, so HeaderAuth kept the
        // old image until a full remount (F5).
        await refetchSession();
        snackbar.success(t("account.profile.saved"));
      } else {
        // Temporary until ProfileSection is retrofitted to useFormErrors (Phase 2+).
        // handleApiError now returns i18n keys — never show the raw key.
        snackbar.error(
          typeof json.error === "string"
            ? resolveFieldError(t, json.error)
            : t("account.profile.saveFailed"),
        );
      }
    } catch {
      snackbar.error(t("account.profile.saveFailed"));
    } finally {
      setUploadingAvatar(false);
    }
  };

  /**
   * The one place a field's rule lives, so the client check and the server-error
   * mapping can never disagree. Returns a localized message, or undefined when
   * the field is fine.
   */
  const fieldError = (field: keyof typeof form): string | undefined => {
    if (field === "name" && form.name.trim().length === 0) {
      return t("account.profile.nameRequired");
    }
    return undefined;
  };

  const validate = () => {
    const errs: Partial<typeof form> = {};
    for (const key of Object.keys(form) as (keyof typeof form)[]) {
      const msg = fieldError(key);
      if (msg) errs[key] = msg;
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // Map a server validation payload (zod treeified via handleApiError) onto the
  // matching form fields so 400s show inline/red on the offending field instead
  // of a generic toast. The message comes from our own rules — the server's zod
  // text is English-only. Fields with no client-side rule of their own (phone)
  // fall back to the generic validation message.
  // Returns true when a field error was applied.
  const applyServerFieldErrors = (details: unknown): boolean => {
    const props = (details as { properties?: Record<string, { errors?: string[] }> } | undefined)
      ?.properties;
    if (!props) return false;
    const errs: Partial<typeof form> = {};
    for (const key of Object.keys(form) as (keyof typeof form)[]) {
      if (props[key]?.errors?.length) errs[key] = fieldError(key) ?? t("errors.validation");
    }
    if (Object.keys(errs).length === 0) return false;
    setErrors(errs);
    return true;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        /* v8 ignore next -- defensive: validate() already blocked save() unless
         * form.name.trim() is non-empty, so the `undefined` fallback is dead here */
        name: form.name.trim() || undefined,
        phone: form.phone.trim() || null,
        dateOfBirth: form.dateOfBirth || null,
        gender: form.gender || null,
      };
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        // Apply the PATCH response immediately so the form does not flash back
        // to the stale AuthContext user when we clear isDirty (the sync effect
        // below would otherwise overwrite with the pre-save session).
        const saved = json.data as {
          name?: string | null;
          phone?: string | null;
          dateOfBirth?: string | Date | null;
          gender?: string | null;
          image?: string | null;
        };
        const nextForm = {
          name: saved.name ?? "",
          phone: saved.phone ?? "",
          dateOfBirth: saved.dateOfBirth ? String(saved.dateOfBirth).split("T")[0] : "",
          gender: saved.gender ?? "",
        };
        setForm(nextForm);
        if (saved.image) setAvatarUrl(saved.image);
        setErrors({});
        // Refetch BEFORE clearing dirty: the sync effect reads `user` from
        // AuthContext; getSession() alone never updates that atom.
        await refetchSession();
        setIsDirty(false);
        snackbar.success(t("account.profile.saved"));
        // No 409 branch: username was the only unique field a user could collide
        // on here, so with it gone (D-313) a conflict is unreachable and would
        // fall through to the generic error toast below.
      } else if (res.status === 400 && applyServerFieldErrors(json.details)) {
        // Field-level validation errors were shown inline; no toast needed.
      } else {
        // Temporary until ProfileSection is retrofitted to useFormErrors (Phase 2+).
        // handleApiError now returns i18n keys — never show the raw key.
        snackbar.error(
          typeof json.error === "string"
            ? resolveFieldError(t, json.error)
            : t("account.profile.saveFailed"),
        );
      }
    } catch {
      snackbar.error(t("account.profile.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const avatarActionLabel = uploadingAvatar
    ? t("common.processing")
    : t("account.profile.avatarUpload");

  return (
    <Paper
      elevation={0}
      sx={{
        borderRadius: `${radius.md}px`,
        border: "1px solid",
        borderColor: "divider",
        overflow: "hidden",
      }}
    >
      {/* Identity band — avatar is the focal point; upload sits on the badge.
          Paid-tier wash reuses HeaderAuth ring glow (`rgba(mainChannel / 0.55)`). */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "auto 1fr" },
          gap: 2.5,
          alignItems: "center",
          px: { xs: 2, sm: 3 },
          pt: 3,
          pb: 2.5,
          borderBottom: "1px solid",
          borderColor: "divider",
          background: bandBackground,
        }}
      >
        <Box sx={{ justifySelf: { xs: "start", sm: "center" } }}>
          <Box sx={{ position: "relative", width: 96, height: 96 }}>
            <Badge
              overlap="circular"
              anchorOrigin={{ vertical: "top", horizontal: "right" }}
              badgeContent={
                planText ? (
                  <Box
                    component="span"
                    sx={{
                      fontSize: "10px",
                      fontWeight: 700,
                      lineHeight: 1,
                      color: badgeColor,
                      border: `1px solid ${badgeColor}`,
                      bgcolor: "background.paper",
                      borderRadius: "10px",
                      px: 0.6,
                      py: 0.25,
                      letterSpacing: "0.03em",
                      whiteSpace: "nowrap",
                      transform: "translate(4px, -4px)",
                      boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                    }}
                  >
                    {planText}
                  </Box>
                ) : null
              }
            >
              <Avatar
                src={avatarUrl || undefined}
                sx={{
                  width: 96,
                  height: 96,
                  fontSize: "1.75rem",
                  bgcolor: "primary.main",
                  ...(ring
                    ? {
                        border: `2px solid ${ring.border}`,
                        boxShadow: `0 0 0 2px ${ring.glow}`,
                      }
                    : {
                        border: "3px solid",
                        borderColor: "background.paper",
                        boxShadow: (theme) =>
                          `0 0 0 2px ${theme.palette.primary.light}55, ${theme.shadows[2]}`,
                      }),
                }}
              >
                {!avatarUrl && initials}
              </Avatar>
            </Badge>
            <IconButton
              size="small"
              disabled={uploadingAvatar}
              aria-label={avatarActionLabel}
              onClick={() => setAvatarPickerOpen(true)}
              sx={{
                position: "absolute",
                right: 0,
                bottom: 0,
                width: 32,
                height: 32,
                bgcolor: "primary.main",
                color: "primary.contrastText",
                border: "2.5px solid",
                borderColor: "background.paper",
                boxShadow: 1,
                zIndex: 1,
                "&:hover": { bgcolor: "primary.dark" },
                "&.Mui-disabled": {
                  bgcolor: "primary.main",
                  color: "primary.contrastText",
                  opacity: 0.85,
                },
              }}
            >
              {uploadingAvatar ? (
                <CircularProgress size={14} color="inherit" />
              ) : (
                <UploadIcon size={14} />
              )}
            </IconButton>
          </Box>
        </Box>

        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h2"
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 600,
              fontSize: "1.375rem",
              lineHeight: 1.2,
              mb: 1.25,
            }}
          >
            {user?.name || user?.email}
          </Typography>
          {user?.role && (
            <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, mb: 1.25 }}>
              <ModernChip tone={roleTone} label={t(`account.role.${user.role}`)} />
            </Stack>
          )}
          <Stack
            direction="row"
            useFlexGap
            sx={{
              flexWrap: "wrap",
              alignItems: "center",
              gap: { xs: 0.75, sm: 1.5 },
              color: "text.secondary",
            }}
          >
            <Stack
              direction="row"
              sx={{
                alignItems: "center",
                gap: 0.5,
                color: user?.emailVerified ? "success.main" : "warning.main",
                fontWeight: 600,
              }}
            >
              {user?.emailVerified ? <CheckCircleIcon size={15} /> : <AlertIcon size={15} />}
              <Typography variant="caption" sx={{ fontWeight: 600, color: "inherit" }}>
                {user?.emailVerified
                  ? t("account.profile.emailVerified")
                  : t("account.profile.emailUnverified")}
              </Typography>
            </Stack>
            {joinedDate && (
              <>
                <Box
                  aria-hidden
                  sx={{
                    width: 3,
                    height: 3,
                    borderRadius: "50%",
                    bgcolor: "text.disabled",
                    display: { xs: "none", sm: "block" },
                  }}
                />
                <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                  <CalendarIcon size={15} />
                  <Typography variant="caption">
                    {t("account.profile.joined", { date: joinedDate })}
                  </Typography>
                </Stack>
              </>
            )}
          </Stack>
        </Box>
      </Box>

      {/* Personal info fields.
          This is its OWN <form>, deliberately: with no form element on the page
          Chrome's password manager pairs the nearest text input with the password
          box in the change-password card below and fills it with the saved
          sign-in email — which is how "Số điện thoại" ended up holding an email.
          `autoComplete="off"` alone does not stop that (Chrome ignores it for
          password-manager fill); the form boundary is what breaks the pairing.
          onSubmit is neutralised and the button is type="button" so the form
          element never navigates. */}
      <Box
        component="form"
        autoComplete="off"
        onSubmit={(e: React.FormEvent) => e.preventDefault()}
      >
        <Box sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography
            component="h3"
            sx={{
              fontSize: "0.8125rem",
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: "text.secondary",
              mb: 2.25,
            }}
          >
            {t("account.profile.personalInfo")}
          </Typography>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 2,
            }}
          >
            <ModernTextField
              label={t("common.name")}
              value={form.name}
              onChange={(e) => handleFieldChange("name", e.target.value)}
              error={Boolean(errors.name)}
              helperText={errors.name}
              required
              autoComplete="off"
              fullWidth
            />

            <ModernDateTimePicker
              mode="date"
              label={t("account.profile.dateOfBirth")}
              value={form.dateOfBirth ? new Date(`${form.dateOfBirth}T00:00:00`) : null}
              onChange={(v) =>
                handleFieldChange("dateOfBirth", v ? fmtDate(v as Date, "yyyy-MM-dd") : "")
              }
              maxDateTime={new Date()}
              fullWidth
            />

            {/* Email is the account identity (D-313) — disabled, not editable.
                Hint lives in a help tooltip on the field (end adornment), not a
                permanent caption. pointerEvents:auto so hover still works while
                the input itself is disabled. */}
            <ModernTextField
              label={t("common.email")}
              value={user?.email ?? ""}
              disabled
              autoComplete="off"
              fullWidth
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <Box sx={{ pointerEvents: "auto" }}>
                        <ModernHelpTooltip
                          title={t("account.profile.emailIdentityHint")}
                          variant="info"
                          bare
                          ariaLabel={t("account.profile.emailIdentityHint")}
                        />
                      </Box>
                    </InputAdornment>
                  ),
                },
              }}
            />

            {/* Phone. autoComplete="off" like every field here: this is a profile
                form, and Chrome's password manager was filling the saved sign-in
                email into this box (which then fails the server's max-20 rule).
                error/helperText are wired because without them a 400 on this field
                was invisible: applyServerFieldErrors suppresses the toast once it
                maps a field, so the save failed with no feedback at all. */}
            <ModernTextField
              label={t("account.profile.phone")}
              placeholder={t("account.profile.phonePlaceholder")}
              value={form.phone}
              onChange={(e) => handleFieldChange("phone", e.target.value)}
              error={Boolean(errors.phone)}
              helperText={errors.phone}
              autoComplete="off"
              fullWidth
            />

            <Box sx={{ gridColumn: { sm: "1 / -1" } }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mb: 0.75, fontWeight: 600 }}
              >
                {t("account.profile.gender")}
              </Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={form.gender || null}
                aria-label={t("account.profile.gender")}
                onChange={(_, v: string | null) => {
                  if (v != null) handleFieldChange("gender", v);
                }}
                sx={{
                  p: 0.375,
                  gap: 0.25,
                  borderRadius: `${radius.sm}px`,
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundColor: "background.body",
                  "& .MuiToggleButtonGroup-grouped": {
                    m: 0,
                    border: 0,
                    borderRadius: `${radius.xs}px !important`,
                  },
                  "& .MuiToggleButton-root": {
                    textTransform: "none",
                    fontWeight: 600,
                    fontSize: "0.875rem",
                    px: 2.25,
                    py: 0.875,
                    color: "text.secondary",
                    "&.Mui-selected": {
                      color: "primary.main",
                      backgroundColor: "background.paper",
                      boxShadow: 1,
                      "&:hover": { backgroundColor: "background.paper" },
                    },
                  },
                }}
              >
                <ToggleButton value="male">{t("account.profile.genderMale")}</ToggleButton>
                <ToggleButton value="female">{t("account.profile.genderFemale")}</ToggleButton>
                <ToggleButton value="other">{t("account.profile.genderOther")}</ToggleButton>
              </ToggleButtonGroup>
            </Box>
          </Box>
        </Box>

        <Stack
          direction="row"
          sx={{
            justifyContent: "flex-end",
            px: { xs: 2, sm: 3 },
            py: 1.75,
            bgcolor: "background.body",
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          <ModernButton
            type="button"
            buttonVariant="primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? t("account.profile.saving") : t("common.save")}
          </ModernButton>
        </Stack>
      </Box>

      <ImagePickerDialog
        open={avatarPickerOpen}
        onClose={() => setAvatarPickerOpen(false)}
        confirmLabel={t("account.profile.avatarUpload")}
        // Account avatar API accepts any signed-in role; the default media
        // upload route 403s students. Library is teacher-owned course media —
        // not applicable for a profile photo (owner asked Upload | URL only).
        uploadEndpoint="/api/account/avatar"
        showLibrary={false}
        onSelect={handleAvatarPicked}
      />
    </Paper>
  );
}
