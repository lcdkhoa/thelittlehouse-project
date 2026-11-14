"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Box, Button, CircularProgress, Paper, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import { CheckCircleIcon, CheckIcon, XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import TimeMargin, { timeMarginCellSx } from "@/app/admin/components/TimeMargin";

interface RevocationItem {
  id: string;
  reason: string;
  createdAt: string;
  code: string;
  studentName: string;
  courseTitle: string;
  requesterName: string;
}

export default function RevocationQueue({ items }: { items: RevocationItem[] }) {
  const { t } = useTranslation();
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
    <Box>
      {formError && (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      )}

      {items.length === 0 ? (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 1,
            p: 3,
            border: "1px dashed",
            borderColor: "divider",
            borderRadius: "var(--lh-radius-md)",
            color: "text.secondary",
          }}
        >
          <CheckCircleIcon size={32} />
          <Typography variant="body2">{t("admin.certificates.allClear")}</Typography>
        </Box>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {items.map((item) => (
            <Paper
              key={item.id}
              elevation={0}
              sx={{
                display: "grid",
                gridTemplateColumns: "110px minmax(0, 1fr) auto",
                gap: 2,
                alignItems: "start",
                p: 2,
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                borderRadius: "var(--lh-radius-md)",
              }}
            >
              <Box sx={{ ...(timeMarginCellSx as object), width: "auto", pr: 2 }}>
                <TimeMargin at={item.createdAt} />
              </Box>

              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle1" sx={{ lineHeight: 1.3 }}>
                  <Box component="span" sx={{ fontWeight: 700 }}>
                    {item.courseTitle}
                  </Box>
                  {" — "}
                  <Box component="span">{item.studentName}</Box>
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ display: "block", mt: 0.25, color: "text.secondary" }}
                >
                  {t("admin.certificates.requestedBy", { name: item.requesterName })}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    display: "block",
                    mt: 0.25,
                    fontFamily: "var(--font-mono)",
                    color: "text.secondary",
                  }}
                >
                  {t("admin.certificates.colCode")}: {item.code}
                </Typography>
                <Box
                  sx={{
                    mt: 1,
                    px: 1,
                    py: 0.75,
                    bgcolor: "action.hover",
                    borderRadius: "var(--lh-radius-sm)",
                  }}
                >
                  <Typography variant="body2">
                    <Box component="strong" sx={{ fontWeight: 700 }}>
                      {t("admin.certificates.colReason")}:
                    </Box>{" "}
                    {item.reason}
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <Button
                  variant="contained"
                  color="error"
                  startIcon={
                    busy?.code === item.code && busy.action === "approve" ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : (
                      <CheckIcon size={16} />
                    )
                  }
                  disabled={busy?.code === item.code}
                  onClick={() => resolve(item.code, "approve")}
                  sx={{ textTransform: "none", fontWeight: 600 }}
                >
                  {t("admin.certificates.approve")}
                </Button>
                <Button
                  variant="outlined"
                  startIcon={
                    busy?.code === item.code && busy.action === "reject" ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : (
                      <XIcon size={16} />
                    )
                  }
                  disabled={busy?.code === item.code}
                  onClick={() => resolve(item.code, "reject")}
                  sx={{ textTransform: "none", fontWeight: 600 }}
                >
                  {t("admin.certificates.reject")}
                </Button>
              </Box>
            </Paper>
          ))}
        </Box>
      )}
    </Box>
  );
}
