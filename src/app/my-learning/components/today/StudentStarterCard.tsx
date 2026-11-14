"use client";

import { Box, Typography } from "@mui/material";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";

export default function StudentStarterCard() {
  const { t } = useTranslation();
  const steps = [
    t("auth.roleSteps.student.step1"),
    t("auth.roleSteps.student.step2"),
    t("auth.roleSteps.student.step3"),
  ];

  return (
    <Box
      component="section"
      sx={{
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        p: 3,
        mb: 4,
      }}
    >
      <Typography
        variant="h6"
        component="h2"
        sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
      >
        {t("myLearning.today.starter.title")}
      </Typography>
      <Box component="ol" sx={{ listStyle: "none", p: 0, m: 0, mb: 2 }}>
        {steps.map((label, index) => (
          <Box
            key={label}
            component="li"
            sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.5 }}
          >
            <Typography component="span" variant="body1" sx={{ fontWeight: 600 }}>
              {index + 1}.
            </Typography>
            <Typography variant="body1" sx={{ color: "text.primary" }}>
              {label}
            </Typography>
          </Box>
        ))}
      </Box>
      <ModernButton component={Link} href="/courses" buttonVariant="primary">
        {t("myLearning.today.starter.cta")}
      </ModernButton>
    </Box>
  );
}
