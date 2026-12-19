"use client";

import { useState } from "react";
import Link from "next/link";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { format as fmtDate } from "date-fns";
import RoleSwitchModal from "@/components/Auth/RoleSwitchModal";
import ModernMarginRow from "@/components/ModernMarginRow";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernField from "@/components/ModernField";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import ModernTextField from "@/components/ModernTextField";
import {
  AlertIcon,
  CheckCircleIcon,
  CheckIcon,
  CreditCardIcon,
  LanguageIcon,
  PencilIcon,
  SwapHorizontalIcon,
  XIcon,
} from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { useLocale, useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import type { AccountTicketData } from "@/lib/account-ticket";
import { formatDate, formatVnd } from "@/utils/format";
import { ticketVariant } from "./ticket-variant";

export interface ProfileDetailsProps {
  data: AccountTicketData;
}

type EditableField = "name" | "dateOfBirth" | "phone" | "gender";

export default function ProfileDetails({ data }: ProfileDetailsProps) {
  const { t } = useTranslation();
  const { locale, setLocale } = useLocale();
  const { user, refetchSession } = useAuth();
  const snackbar = useSnackbar();

  const [editing, setEditing] = useState<EditableField | null>(null);
  const [draft, setDraft] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [roleSwitchOpen, setRoleSwitchOpen] = useState(false);

  const {
    fieldProps,
    formError,
    formErrorProps,
    fieldErrors,
    submit,
    clearField,
    setFieldError,
    applyError,
    reset: resetErrors,
  } = useFormErrors({
    t,
    idPrefix: "profile",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: {
      form: t("account.profile.saveFailed"),
      system: t("account.profile.saveFailed"),
    },
  });

  const getOriginalValue = (field: EditableField): string => {
    if (field === "name") return user?.name ?? "";
    if (field === "dateOfBirth") return user?.dateOfBirth ? user.dateOfBirth.split("T")[0] : "";
    if (field === "phone") return user?.phone ?? "";
    if (field === "gender") return user?.gender ?? "";
    return "";
  };

  const fieldError = (field: EditableField, value: string): string | undefined => {
    if (field === "name") {
      if (value.trim().length === 0) return "account.profile.nameRequired";
      if (value.trim().length > 120) return "errors.field.nameTooLong";
    }
    if (field === "phone" && value.trim().length > 20) {
      return "errors.field.profilePhoneTooLong";
    }
    return undefined;
  };

  const handleStartEdit = (field: EditableField) => {
    if (editing && editing !== field) {
      const isDirty = draft !== getOriginalValue(editing);
      if (isDirty) {
        applyError({ success: false, error: t("account.profile.finishOtherRow") }, 400, {
          form: t("account.profile.finishOtherRow"),
        });
        const el = document.getElementById(`profile-${editing}`);
        el?.focus();
        return;
      }
    }
    resetErrors();
    setEditing(field);
    setDraft(getOriginalValue(field));
  };

  const handleCancel = () => {
    resetErrors();
    setEditing(null);
    setDraft("");
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (!editing) return;
    if (fieldErrors[editing]) {
      const message = fieldError(editing, value);
      if (message) setFieldError(editing, message);
      else clearField(editing);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      handleCancel();
    }
  };

  const handleDateKeyDown = (e: React.KeyboardEvent) => {
    if (e.defaultPrevented) return;
    handleKeyDown(e);
  };

  const handleSave = async () => {
    if (saving) return; // Review Focus 2
    if (!editing) return;

    const message = fieldError(editing, draft);
    if (message) {
      setFieldError(editing, message);
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {};
      if (editing === "name") {
        payload.name = draft.trim();
      } else if (editing === "phone") {
        payload.phone = draft.trim() || null;
      } else if (editing === "dateOfBirth") {
        payload.dateOfBirth = draft || null;
      } else if (editing === "gender") {
        payload.gender = draft || null;
      }

      const result = await submit<Record<string, unknown>>(() =>
        fetch("/api/account/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );

      if (result.ok) {
        await refetchSession();
        setEditing(null);
        setDraft("");
        snackbar.success(t("account.profile.saved"));
      }
    } finally {
      setSaving(false);
    }
  };

  const variant = ticketVariant(data);
  const showBilling = variant === "paid" || variant === "free";

  const renderEditActions = () => (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
      <ModernButton
        size="small"
        buttonVariant="primary"
        onClick={handleSave}
        loading={saving}
        aria-label={t("common.save")}
        startIcon={<CheckIcon aria-hidden />}
      >
        {t("common.save")}
      </ModernButton>
      <ModernButton
        size="small"
        buttonVariant="ghost"
        onClick={handleCancel}
        disabled={saving}
        aria-label={t("common.cancel")}
        startIcon={<XIcon aria-hidden />}
      >
        {t("common.cancel")}
      </ModernButton>
    </Stack>
  );

  return (
    <Box sx={{ mt: 3.5 }}>
      {formError && (
        <ModernAlert severity="error" onClose={resetErrors} sx={{ mb: 2 }} {...formErrorProps}>
          {formError}
        </ModernAlert>
      )}

      <Typography
        component="h3"
        sx={{
          fontFamily: "var(--font-display)",
          fontWeight: 600,
          fontSize: "var(--lh-text-base)",
          mb: 1,
        }}
      >
        {t("account.profile.personalInfo")}
      </Typography>

      <Box sx={{ display: "flex", flexDirection: "column" }}>
        {/* Row 1: Full name */}
        <ModernMarginRow
          margin={t("common.name")}
          action={
            editing === "name" ? (
              renderEditActions()
            ) : (
              <ModernButton
                size="small"
                buttonVariant="ghost"
                onClick={() => handleStartEdit("name")}
                aria-label={`${t("account.profile.edit")} ${t("common.name")}`}
                startIcon={<PencilIcon aria-hidden />}
              >
                {t("account.profile.edit")}
              </ModernButton>
            )
          }
        >
          {editing === "name" ? (
            <Box
              component="form"
              autoComplete="off"
              onSubmit={(e: React.FormEvent) => {
                e.preventDefault();
                handleSave();
              }}
            >
              <ModernTextField
                label={t("common.name")}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={handleKeyDown}
                required
                autoComplete="off"
                fullWidth
                autoFocus
                {...fieldProps("name")}
              />
            </Box>
          ) : (
            <Typography sx={{ fontSize: "var(--lh-text-md)", py: 0.5 }}>
              {user?.name || t("account.profile.notSet")}
            </Typography>
          )}
        </ModernMarginRow>

        {/* Row 2: Date of birth */}
        <ModernMarginRow
          margin={t("account.profile.dateOfBirth")}
          action={
            editing === "dateOfBirth" ? (
              renderEditActions()
            ) : (
              <ModernButton
                size="small"
                buttonVariant="ghost"
                onClick={() => handleStartEdit("dateOfBirth")}
                aria-label={`${t("account.profile.edit")} ${t("account.profile.dateOfBirth")}`}
                startIcon={<PencilIcon aria-hidden />}
              >
                {t("account.profile.edit")}
              </ModernButton>
            )
          }
        >
          {editing === "dateOfBirth" ? (
            <Box
              component="form"
              autoComplete="off"
              onKeyDown={handleDateKeyDown}
              onSubmit={(e: React.FormEvent) => {
                e.preventDefault();
                handleSave();
              }}
            >
              <ModernDateTimePicker
                mode="date"
                label={t("account.profile.dateOfBirth")}
                value={draft ? new Date(`${draft}T00:00:00`) : null}
                onChange={(v) => handleDraftChange(v ? fmtDate(v as Date, "yyyy-MM-dd") : "")}
                maxDateTime={new Date()}
                fullWidth
                {...fieldProps("dateOfBirth")}
              />
            </Box>
          ) : (
            <Typography sx={{ fontSize: "var(--lh-text-md)", py: 0.5 }}>
              {user?.dateOfBirth
                ? formatDate(user.dateOfBirth, locale)
                : t("account.profile.notSet")}
            </Typography>
          )}
        </ModernMarginRow>

        {/* Row 3: Phone number */}
        <ModernMarginRow
          margin={t("account.profile.phone")}
          action={
            editing === "phone" ? (
              renderEditActions()
            ) : (
              <ModernButton
                size="small"
                buttonVariant="ghost"
                onClick={() => handleStartEdit("phone")}
                aria-label={`${t("account.profile.edit")} ${t("account.profile.phone")}`}
                startIcon={<PencilIcon aria-hidden />}
              >
                {t("account.profile.edit")}
              </ModernButton>
            )
          }
        >
          {editing === "phone" ? (
            <Box
              component="form"
              autoComplete="off"
              onSubmit={(e: React.FormEvent) => {
                e.preventDefault();
                handleSave();
              }}
            >
              <ModernTextField
                label={t("account.profile.phone")}
                placeholder={t("account.profile.phonePlaceholder")}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={handleKeyDown}
                autoComplete="off"
                fullWidth
                autoFocus
                {...fieldProps("phone")}
              />
            </Box>
          ) : (
            <Typography sx={{ fontSize: "var(--lh-text-md)", py: 0.5 }}>
              {user?.phone || t("account.profile.notSet")}
            </Typography>
          )}
        </ModernMarginRow>

        {/* Row 4: Gender */}
        <ModernMarginRow
          margin={t("account.profile.gender")}
          action={
            editing === "gender" ? (
              renderEditActions()
            ) : (
              <ModernButton
                size="small"
                buttonVariant="ghost"
                onClick={() => handleStartEdit("gender")}
                aria-label={`${t("account.profile.edit")} ${t("account.profile.gender")}`}
                startIcon={<PencilIcon aria-hidden />}
              >
                {t("account.profile.edit")}
              </ModernButton>
            )
          }
        >
          {editing === "gender" ? (
            <Box
              component="form"
              autoComplete="off"
              onKeyDown={handleKeyDown}
              onSubmit={(e: React.FormEvent) => {
                e.preventDefault();
                handleSave();
              }}
            >
              <ModernField label={t("account.profile.gender")} {...fieldProps("gender")}>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={draft || null}
                  onChange={(_, v: string | null) => {
                    if (v != null) handleDraftChange(v);
                  }}
                  sx={{
                    p: 0.375,
                    gap: 0.25,
                    borderRadius: "var(--lh-radius-sm)",
                    border: "1px solid",
                    borderColor: "divider",
                    backgroundColor: "background.body",
                    "& .MuiToggleButtonGroup-grouped": {
                      m: 0,
                      border: 0,
                      borderRadius: "var(--lh-radius-xs) !important",
                    },
                    "& .MuiToggleButton-root": {
                      textTransform: "none",
                      fontWeight: 600,
                      fontSize: "var(--lh-text-md)",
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
              </ModernField>
            </Box>
          ) : (
            <Typography sx={{ fontSize: "var(--lh-text-md)", py: 0.5 }}>
              {user?.gender === "male"
                ? t("account.profile.genderMale")
                : user?.gender === "female"
                  ? t("account.profile.genderFemale")
                  : user?.gender === "other"
                    ? t("account.profile.genderOther")
                    : t("account.profile.notSet")}
            </Typography>
          )}
        </ModernMarginRow>

        {/* Row 5: Email (Uneditable) */}
        <ModernMarginRow margin={t("common.email")}>
          <Stack
            direction="row"
            spacing={1.5}
            sx={{ alignItems: "center", flexWrap: "wrap", py: 0.5 }}
          >
            <Typography sx={{ fontSize: "var(--lh-text-md)" }}>{user?.email}</Typography>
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
            <ModernHelpTooltip
              title={t("account.profile.emailIdentityHint")}
              variant="info"
              bare
              ariaLabel={t("account.profile.emailIdentityHint")}
            />
          </Stack>
        </ModernMarginRow>

        {/* Row 6: Role */}
        <ModernMarginRow
          margin={t("account.role.label")}
          action={
            (user?.role ?? data.role) !== "admin" ? (
              <ModernButton
                size="small"
                buttonVariant="ghost"
                onClick={() => setRoleSwitchOpen(true)}
                aria-label={t("account.roleSwitch.changeRole")}
                startIcon={<SwapHorizontalIcon aria-hidden />}
              >
                {t("account.roleSwitch.changeRole")}
              </ModernButton>
            ) : undefined
          }
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", py: 0.5 }}>
            <ModernChip
              tone={
                (user?.role ?? data.role) === "admin"
                  ? "son"
                  : (user?.role ?? data.role) === "teacher"
                    ? "brand"
                    : "neutral"
              }
              label={t(`account.role.${user?.role ?? data.role}`)}
            />
          </Stack>
        </ModernMarginRow>

        {/* Row 7: Language */}
        <ModernMarginRow
          margin={t("account.profile.language")}
          action={
            <ModernButton
              size="small"
              buttonVariant="ghost"
              onClick={() => setLocale(locale === "vi" ? "en" : "vi")}
              aria-label={t("account.profile.changeLanguage")}
              startIcon={<LanguageIcon aria-hidden />}
            >
              {t("account.profile.changeLanguage")}
            </ModernButton>
          }
        >
          <Typography sx={{ fontSize: "var(--lh-text-md)", py: 0.5 }}>
            {t(`account.profile.languageName.${locale}`)}
          </Typography>
        </ModernMarginRow>
      </Box>

      {/* Billing section (only for teacher + billing: paid or free) */}
      {showBilling && (
        <Box sx={{ mt: 3.5 }}>
          <Typography
            component="h3"
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 600,
              fontSize: "var(--lh-text-base)",
              mb: 1,
            }}
          >
            {t("account.profile.section.billing")}
          </Typography>

          <ModernMarginRow
            margin={t("account.profile.billingRow")}
            action={
              <ModernButton
                component={Link}
                href="/account/subscription"
                size="small"
                buttonVariant="ghost"
                aria-label={t("account.profile.managePlan")}
                startIcon={<CreditCardIcon aria-hidden />}
              >
                {t("account.profile.managePlan")}
              </ModernButton>
            }
          >
            <Typography sx={{ fontSize: "var(--lh-text-md)", py: 0.5 }}>
              {data.period ? (
                <>
                  {t(`pricing.interval.${data.period.interval}`)}{" "}
                  <Typography
                    component="span"
                    sx={{ color: "text.secondary", fontSize: "var(--lh-text-sm)", ml: 1 }}
                  >
                    {formatVnd(data.period.amount, locale)}
                  </Typography>
                </>
              ) : (
                data.planName
              )}
            </Typography>
          </ModernMarginRow>
        </Box>
      )}

      {user?.role && user.role !== "admin" && (
        <RoleSwitchModal
          open={roleSwitchOpen}
          onClose={() => setRoleSwitchOpen(false)}
          targetRole={user.role === "teacher" ? "student" : "teacher"}
        />
      )}
    </Box>
  );
}
