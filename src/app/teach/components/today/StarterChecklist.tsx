"use client";

import { Box, Typography } from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import { CheckIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { TeacherStarter } from "@/lib/teacher-today";
import CreateCourseButton from "../CreateCourseButton";

interface StarterChecklistProps {
  starter: TeacherStarter;
}

export default function StarterChecklist({ starter }: StarterChecklistProps) {
  const { t } = useTranslation();

  if (starter.hasCourse && starter.hasLesson && starter.hasStudent) {
    return null;
  }

  const steps = [
    { key: "step1", label: t("auth.roleSteps.teacher.step1"), done: starter.hasCourse },
    { key: "step2", label: t("auth.roleSteps.teacher.step2"), done: starter.hasLesson },
    { key: "step3", label: t("auth.roleSteps.teacher.step3"), done: starter.hasStudent },
  ];

  return (
    <Box component="section" aria-labelledby="teacher-starter-title">
      <Typography
        id="teacher-starter-title"
        variant="h6"
        component="h2"
        sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
      >
        {t("teach.today.starter.title")}
      </Typography>
      <Box component="ol" sx={{ listStyle: "none", p: 0, m: 0 }}>
        {steps.map((step, index) => {
          const stepNumber = index + 1;
          return (
            <Box
              key={step.key}
              component="li"
              sx={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 1,
                py: 0.75,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                {step.done ? (
                  <>
                    <CheckIcon size={18} sx={{ color: "success.main" }} />
                    <Box component="span" sx={visuallyHidden}>
                      {t("teach.today.starter.done")}
                    </Box>
                  </>
                ) : (
                  <Typography component="span" variant="body1" sx={{ fontWeight: 600 }}>
                    {stepNumber}.
                  </Typography>
                )}
                <Typography
                  variant="body1"
                  sx={{
                    color: step.done ? "text.secondary" : "text.primary",
                    textDecoration: step.done ? "line-through" : "none",
                  }}
                >
                  {step.label}
                </Typography>
              </Box>
              {!step.done && stepNumber === 1 && <CreateCourseButton />}
              {!step.done && stepNumber === 2 && starter.firstCourseId && (
                <ModernButton
                  component={Link}
                  href={`/teach/courses/${starter.firstCourseId}`}
                  buttonVariant="secondary"
                  size="small"
                >
                  {t("teach.today.starter.go")}
                </ModernButton>
              )}
              {!step.done && stepNumber === 3 && starter.firstCourseId && (
                <ModernButton
                  component={Link}
                  href={`/teach/classroom/${starter.firstCourseId}`}
                  buttonVariant="secondary"
                  size="small"
                >
                  {t("teach.today.starter.go")}
                </ModernButton>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
