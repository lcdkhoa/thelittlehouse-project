"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { LockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import ModernAlert from "@/components/ModernAlert";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import type { LockScope } from "@/lib/module-gating";

const BASE: Record<LockScope, string> = {
  module: "/api/modules",
  section: "/api/sections",
  lesson: "/api/lessons",
};

// Chương giữ khoá i18n cũ; nhóm/bài có chuỗi riêng (D-410).
const COPY: Record<LockScope, string> = {
  module: "courses.unlock",
  section: "courses.unlock.scope.section",
  lesson: "courses.unlock.scope.lesson",
};

/**
 * Password unlock for a gated module / section / lesson (D-410). On success records
 * the unlock server-side (or the simulate cookie, D-349) and refreshes so the
 * now-accessible content renders.
 *
 * `simulate` thêm `?simulate=1`: route chỉ hoãn `assertLearner` cho nhân sự khi có cờ
 * đó — thiếu nó, chủ khoá đang mô phỏng học sinh bị 403 khi nhập mật khẩu.
 */
export default function UnlockForm({
  scope,
  targetId,
  simulate = false,
  shareToken,
}: {
  scope: LockScope;
  targetId: string;
  simulate?: boolean;
  shareToken?: string | null;
}) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const { fieldProps, formError, formErrorProps, submit, clearField } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    idPrefix: "unlock",
    fallbacks: { form: t("courses.unlock.failed"), system: t("courses.unlock.error") },
  });

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    const qs = new URLSearchParams();
    if (simulate) qs.set("simulate", "1");
    if (shareToken) qs.set("share", shareToken);
    const query = qs.toString() ? `?${qs.toString()}` : "";
    const result = await submit(() =>
      fetch(`${BASE[scope]}/${targetId}/unlock${query}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      }),
    );
    setPending(false);
    if (!result.ok) return;
    snackbar.success(t(`${COPY[scope]}.success`));
    router.refresh();
  };

  return (
    <Box component="form" onSubmit={onSubmit} sx={{ maxWidth: 360 }}>
      <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
        <LockIcon size={40} sx={{ color: "text.secondary" }} />
        <Typography variant="h5">{t(`${COPY[scope]}.title`)}</Typography>
        <Typography variant="body2" color="text.secondary">
          {t(`${COPY[scope]}.description`)}
        </Typography>
        {formError ? (
          <ModernAlert severity="error" sx={{ width: "100%" }} {...formErrorProps}>
            {formError}
          </ModernAlert>
        ) : null}
        <ModernTextField
          label={t("courses.unlock.passwordLabel")}
          kind="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clearField("password");
          }}
          required
          fullWidth
          autoComplete="off"
          {...fieldProps("password")}
        />
        <ModernButton type="submit" loading={pending} loadingPosition="start">
          {pending ? t("courses.unlock.submitting") : t("courses.unlock.submit")}
        </ModernButton>
      </Stack>
    </Box>
  );
}
