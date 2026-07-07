"use client";

import {
  Avatar,
  Box,
  Button,
  Chip,
  FormControlLabel,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import UploadIcon from "@mui/icons-material/Upload";
import VerifiedOutlinedIcon from "@mui/icons-material/VerifiedOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import { format as fmtDate } from "date-fns";
import { useRef, useState, useEffect } from "react";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernTextField from "@/components/ModernTextField";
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
  };

  const initials = (user?.name ?? user?.email ?? "?")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  // Account badges. Colors map to Lumen semantic tokens (never raw hex):
  // role admin → Son (secondary), teacher → Pine (primary), student → neutral;
  // tier premium → Pine, ultra → Straw (warning); free → subtle outlined.
  // Tier is read from the entitlement layer (planKey), never `user.tier`.
  const roleColor =
    user?.role === "admin" ? "secondary" : user?.role === "teacher" ? "primary" : "default";
  const tierLabel =
    planKey === "ultra"
      ? t("account.profile.tierUltra")
      : planKey === "premium"
        ? t("account.profile.tierPremium")
        : t("account.profile.tierFree");
  const tierColor = planKey === "ultra" ? "warning" : planKey === "premium" ? "primary" : "default";
  const isPaidTier = planKey === "premium" || planKey === "ultra";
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
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const validate = () => {
    const errs: Partial<typeof form> = {};
    if (form.name.trim().length === 0) errs.name = t("errors.validation");
    if (form.username && form.username.length < 3) errs.username = t("errors.validation");
    if (form.username && !/^[a-zA-Z0-9_]+$/.test(form.username))
      errs.username = t("errors.validation");
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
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
        // Refresh Better Auth session so updated fields propagate to AuthContext
        await authClient.getSession({ fetchOptions: { cache: "no-store" } });
        snackbar.success(t("account.profile.saved"));
      } else {
        const msg =
          res.status === 409
            ? t("account.profile.usernameTaken")
            : (json.error ?? t("account.profile.saveFailed"));
        snackbar.error(msg);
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
            {user?.role && (
              <Chip
                size="small"
                label={t(`account.role.${user.role}`)}
                color={roleColor}
                variant={roleColor === "default" ? "outlined" : "filled"}
                sx={{ fontWeight: 600 }}
              />
            )}
            {/* Subscription tier */}
            <Chip
              size="small"
              label={tierLabel}
              color={tierColor}
              variant={isPaidTier ? "filled" : "outlined"}
              sx={{ fontWeight: 600 }}
            />
            {/* Email verification */}
            <Chip
              size="small"
              icon={user?.emailVerified ? <VerifiedOutlinedIcon /> : <WarningAmberOutlinedIcon />}
              label={
                user?.emailVerified
                  ? t("account.profile.emailVerified")
                  : t("account.profile.emailUnverified")
              }
              color={user?.emailVerified ? "success" : "warning"}
              variant={user?.emailVerified ? "filled" : "outlined"}
              sx={{ fontWeight: 600 }}
            />
            {/* Joined date */}
            {joinedDate && (
              <Stack
                direction="row"
                sx={{ alignItems: "center", gap: 0.5, color: "text.secondary", ml: 0.5 }}
              >
                <CalendarMonthOutlinedIcon sx={{ fontSize: 16 }} />
                <Typography variant="caption">
                  {t("account.profile.joined", { date: joinedDate })}
                </Typography>
              </Stack>
            )}
          </Stack>
        </Box>

        {/* Upload control */}
        <Box>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleAvatarChange}
            id="avatar-file-input"
          />
          <Button
            component="label"
            htmlFor="avatar-file-input"
            variant="outlined"
            size="small"
            startIcon={<UploadIcon />}
            disabled={uploadingAvatar}
          >
            {uploadingAvatar ? t("common.processing") : t("account.profile.avatarUpload")}
          </Button>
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
            autoComplete="username"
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
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? t("account.profile.saving") : t("common.save")}
          </Button>
        </Stack>
      </Box>
    </Paper>
  );
}
