"use client";

import {
  Avatar,
  Box,
  FormControlLabel,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import { format as fmtDate } from "date-fns";
import { useRef, useState, useEffect } from "react";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernTextField from "@/components/ModernTextField";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import {
  UploadIcon,
  CheckCircleIcon,
  AlertIcon,
  CalendarIcon,
  CrownIcon,
} from "@/components/icons";
import { authClient } from "@/lib/auth-client";
import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Editable profile section on the /account page.
 * Handles: avatar upload, name, username, date of birth, phone, gender.
 */
export default function ProfileSection() {
  const { t, locale } = useTranslation();
  const { user } = useAuth();
  const { planKey } = useEntitlements();
  const snackbar = useSnackbar();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    name: user?.name ?? "",
    username: user?.username ?? "",
    phone: user?.phone ?? "",
    dateOfBirth: user?.dateOfBirth ? user.dateOfBirth.split("T")[0] : "",
    gender: user?.gender ?? "",
  });
  const [avatarUrl, setAvatarUrl] = useState(user?.image ?? "");
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [errors, setErrors] = useState<Partial<typeof form>>({});
  const [isDirty, setIsDirty] = useState(false);

  // Sync form state when user changes (e.g. after background session refetch)
  useEffect(() => {
    if (user && !isDirty) {
      setForm({
        name: user.name ?? "",
        username: user.username ?? "",
        phone: user.phone ?? "",
        dateOfBirth: user.dateOfBirth ? user.dateOfBirth.split("T")[0] : "",
        gender: user.gender ?? "",
      });
      setAvatarUrl(user.image ?? "");
    }
  }, [user, isDirty]);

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

  // Account badges. Tones map to Lumen semantic tokens (never raw hex):
  // role admin → son, teacher → brand (pine), student → neutral;
  // tier ultra → straw+crown, premium → brand, free → neutral.
  // Tier is read from the entitlement layer (planKey), never `user.tier`.
  const roleTone = user?.role === "admin" ? "son" : user?.role === "teacher" ? "brand" : "neutral";
  const tierLabel =
    planKey === "ultra"
      ? t("account.profile.tierUltra")
      : planKey === "premium"
        ? t("account.profile.tierPremium")
        : t("account.profile.tierFree");
  const tierTone = planKey === "ultra" ? "ultra" : planKey === "premium" ? "brand" : "neutral";
  const joinedDate = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  const MAX_AVATAR_BYTES = 1 * 1024 * 1024; // 1 MB

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_AVATAR_BYTES) {
      snackbar.error(t("account.profile.avatarTooLarge"));
      /* v8 ignore next -- defensive: the ref is attached to the mounted <input>
       * whenever this handler can fire (it's the handler's own onChange target) */
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/account/avatar", { method: "POST", body: fd });
      const json = await res.json();
      if (json.success) {
        setAvatarUrl(json.data.url);
        // Refresh Better Auth session so the new image propagates to AuthContext
        await authClient.getSession({ fetchOptions: { cache: "no-store" } });
        snackbar.success(t("account.profile.saved"));
      } else {
        snackbar.error(json.error ?? t("account.profile.saveFailed"));
      }
    } catch {
      snackbar.error(t("account.profile.saveFailed"));
    } finally {
      setUploadingAvatar(false);
      // reset so same file can be picked again
      /* v8 ignore next -- defensive: same reasoning as above, ref is always
       * attached while this handler is reachable */
      if (fileInputRef.current) fileInputRef.current.value = "";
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
    if (field === "username" && form.username) {
      if (form.username.trim().length < 3) return t("account.profile.usernameShort");
      if (!/^[a-zA-Z0-9_]+$/.test(form.username.trim())) return t("account.profile.usernameChars");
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
  // text is English-only, and its `username` issues are not all "too short"
  // (the old map claimed they were). Returns true when a field error was applied.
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
        username: form.username.trim() || null,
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
        setIsDirty(false);
        setErrors({});
        // Refresh Better Auth session so updated fields propagate to AuthContext
        await authClient.getSession({ fetchOptions: { cache: "no-store" } });
        snackbar.success(t("account.profile.saved"));
      } else if (res.status === 409) {
        // Username uniqueness conflict → inline on the username field, not a toast.
        setErrors({ username: t("account.profile.usernameTaken") });
      } else if (res.status === 400 && applyServerFieldErrors(json.details)) {
        // Field-level validation errors were shown inline; no toast needed.
      } else {
        snackbar.error(json.error ?? t("account.profile.saveFailed"));
      }
    } catch {
      snackbar.error(t("account.profile.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper
      elevation={1}
      sx={{
        borderRadius: "16px",
        border: "1px solid",
        borderColor: "divider",
        overflow: "hidden",
      }}
    >
      {/* Header banner — avatar, name, account badges, upload control */}
      <Box
        sx={{
          bgcolor: "background.default",
          borderBottom: "1px solid",
          borderColor: "divider",
          px: 3,
          py: 2.5,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 2,
        }}
      >
        <Avatar
          src={avatarUrl || undefined}
          sx={{ width: 72, height: 72, fontSize: "1.5rem", bgcolor: "primary.main" }}
        >
          {!avatarUrl && initials}
        </Avatar>

        <Box sx={{ flex: 1, minWidth: 200 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
            {user?.name || user?.email}
          </Typography>
          <Stack
            direction="row"
            useFlexGap
            sx={{ flexWrap: "wrap", alignItems: "center", gap: 0.75, mt: 1 }}
          >
            {/* Role */}
            {user?.role && <ModernChip tone={roleTone} label={t(`account.role.${user.role}`)} />}
            {/* Subscription tier */}
            <ModernChip
              tone={tierTone}
              label={tierLabel}
              icon={tierTone === "ultra" ? <CrownIcon size={15} /> : undefined}
            />
            {/* Email verification */}
            <ModernChip
              tone={user?.emailVerified ? "success" : "warning"}
              icon={user?.emailVerified ? <CheckCircleIcon size={15} /> : <AlertIcon size={15} />}
              label={
                user?.emailVerified
                  ? t("account.profile.emailVerified")
                  : t("account.profile.emailUnverified")
              }
            />
            {/* Joined date */}
            {joinedDate && (
              <Stack
                direction="row"
                sx={{ alignItems: "center", gap: 0.5, color: "text.secondary", ml: 0.5 }}
              >
                <CalendarIcon size={16} />
                <Typography variant="caption">
                  {t("account.profile.joined", { date: joinedDate })}
                </Typography>
              </Stack>
            )}
          </Stack>
        </Box>

        {/* Upload control */}
        <Box>
          <ModernButton
            buttonVariant="ghost"
            component="label"
            size="small"
            startIcon={<UploadIcon size={18} />}
            disabled={uploadingAvatar}
          >
            {uploadingAvatar ? t("common.processing") : t("account.profile.avatarUpload")}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleAvatarChange}
            />
          </ModernButton>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
            {t("account.profile.avatarHint")}
          </Typography>
        </Box>
      </Box>

      {/* Personal info fields */}
      <Box sx={{ p: 3 }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 2,
          }}
        >
          {/* Full name – required */}
          <ModernTextField
            label={t("common.name")}
            value={form.name}
            onChange={(e) => handleFieldChange("name", e.target.value)}
            error={Boolean(errors.name)}
            helperText={errors.name}
            required
            autoComplete="name"
            fullWidth
          />

          {/* Username */}
          <ModernTextField
            label={t("account.profile.username")}
            placeholder={t("account.profile.usernamePlaceholder")}
            value={form.username}
            onChange={(e) => handleFieldChange("username", e.target.value)}
            error={Boolean(errors.username)}
            helperText={errors.username}
            // Not a login field — stop the browser autofilling the saved email here.
            autoComplete="off"
            fullWidth
          />

          {/* Date of birth */}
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

          {/* Email (disabled – cannot be changed) */}
          <ModernTextField
            label={t("common.email")}
            value={user?.email ?? ""}
            disabled
            autoComplete="email"
            fullWidth
          />

          {/* Phone */}
          <ModernTextField
            label={t("account.profile.phone")}
            placeholder={t("account.profile.phonePlaceholder")}
            value={form.phone}
            onChange={(e) => handleFieldChange("phone", e.target.value)}
            autoComplete="tel"
            fullWidth
          />

          {/* Gender */}
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
              {t("account.profile.gender")}
            </Typography>
            <RadioGroup
              row
              value={form.gender}
              onChange={(e) => handleFieldChange("gender", e.target.value)}
            >
              <FormControlLabel
                value="male"
                control={<Radio size="small" />}
                label={t("account.profile.genderMale")}
              />
              <FormControlLabel
                value="female"
                control={<Radio size="small" />}
                label={t("account.profile.genderFemale")}
              />
              <FormControlLabel
                value="other"
                control={<Radio size="small" />}
                label={t("account.profile.genderOther")}
              />
            </RadioGroup>
          </Box>
        </Box>

        <Stack direction="row" sx={{ justifyContent: "flex-end", mt: 3 }}>
          <ModernButton buttonVariant="primary" onClick={handleSave} disabled={saving}>
            {saving ? t("account.profile.saving") : t("common.save")}
          </ModernButton>
        </Stack>
      </Box>
    </Paper>
  );
}
