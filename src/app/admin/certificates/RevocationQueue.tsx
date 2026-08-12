"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Box, Button, CircularProgress, Divider, Paper, Stack, Typography } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import ModernEmptyState from "@/components/ModernEmptyState";
import { BanIcon, XIcon, CheckCircleIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { formatDate } from "@/utils/format";

interface RevocationItem {
  id: string;
  reason: string;
  createdAt: string;
  code: string;
  studentName: string;
  courseTitle: string;
}

export default function RevocationQueue({
  items,
  title,
  subtitle,
}: {
  items: RevocationItem[];
  title: string;
  subtitle: string;
}) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  // {code, action}, not a bare code: one flag per row made BOTH buttons spin, so
  // the spinner lied about which action was running (D-347/D4). The row still
  // blocks its other button — one resolution per request — it just doesn't
  // pretend that one is loading too.
  const [busy, setBusy] = useState<{ code: string; action: "approve" | "reject" } | null>(null);
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.certificates.error"), system: t("admin.certificates.error") },
  });

  async function resolve(code: string, action: "approve" | "reject") {
    setBusy({ code, action });
    reset();
    try {
      const result = await submit(() =>
        apiFetch(`/api/admin/certificates/${code}/revoke`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }),
      );
      if (result.ok) {
        snackbar.success(
          action === "approve"
            ? t("admin.certificates.approved")
            : t("admin.certificates.rejected"),
        );
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageContainer tier="wide">
      <PageHeader title={title} subtitle={subtitle} />
      {formError && (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      )}

      {items.length === 0 ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={32} />}
          description={t("admin.certificates.empty")}
        />
      ) : (
        <ModernPanel title={t("common.list")} count={items.length}>
          <Stack spacing={2}>
            {items.map((item) => (
              <Paper
                key={item.id}
                elevation={0}
                sx={{ p: 2.5, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
              >
                <Stack
                  direction={{ xs: "column", md: "row" }}
                  spacing={2}
                  sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                      {item.studentName}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {item.courseTitle}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontFamily: "var(--font-mono)",
                        color: "text.secondary",
                        display: "block",
                        mt: 0.5,
                      }}
                    >
                      {t("admin.certificates.colCode")}: {item.code}
                    </Typography>
                    <Divider sx={{ my: 1 }} />
                    <Typography variant="body2">
                      <strong>{t("admin.certificates.colReason")}:</strong> {item.reason}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("admin.certificates.colRequested")}:{" "}
                      {formatDate(item.createdAt, locale, { withTime: true })}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1.5} sx={{ flexShrink: 0 }}>
                    <Button
                      variant="contained"
                      color="error"
                      startIcon={
                        busy?.code === item.code && busy.action === "approve" ? (
                          <CircularProgress size={16} color="inherit" />
                        ) : (
                          <BanIcon size={16} />
                        )
                      }
                      disabled={busy?.code === item.code}
                      onClick={() => resolve(item.code, "approve")}
                      sx={{ textTransform: "none", fontWeight: 600 }}
                    >
                      {t("admin.certificates.approve")}
                    </Button>
                    <ModernButton
                      buttonVariant="secondary"
                      startIcon={<XIcon size={16} />}
                      loading={busy?.code === item.code && busy.action === "reject"}
                      disabled={busy?.code === item.code}
                      onClick={() => resolve(item.code, "reject")}
                    >
                      {t("admin.certificates.reject")}
                    </ModernButton>
                  </Stack>
                </Stack>
              </Paper>
            ))}
          </Stack>
        </ModernPanel>
      )}
    </PageContainer>
  );
}
