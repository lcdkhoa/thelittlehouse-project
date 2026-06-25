"use client";

import CreditCardOutlinedIcon from "@mui/icons-material/CreditCardOutlined";
import { Box, Button, Paper, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Placeholder Payment section for the account page (Tab 2).
 */
export default function PaymentSection() {
  const { t } = useTranslation();

  return (
    <Paper
      elevation={1}
      sx={{
        p: 3,
        borderRadius: "16px",
        border: "1px solid",
        borderColor: "divider",
        textAlign: "center",
      }}
    >
      <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", py: 2 }}>
        <CreditCardOutlinedIcon sx={{ fontSize: 56, color: "text.secondary", mb: 2 }} />
        <Typography variant="h6" sx={{ mb: 1, fontWeight: 700 }}>
          {t("account.payment.title")}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ maxWidth: 480, mb: 3, mx: "auto" }}
        >
          {t("account.payment.description")}
        </Typography>
        <Button
          variant="outlined"
          disabled
          size="medium"
          sx={{
            borderRadius: "10px",
            textTransform: "none",
          }}
        >
          {t("account.payment.addMethod")}
        </Button>
      </Box>
    </Paper>
  );
}
