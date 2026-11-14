"use client";

import { Box, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { bcp47 } from "@/utils/format";

export interface StudentTodayHeaderProps {
  userName?: string | null;
  dueTodayCount: number;
  now: Date;
}

export default function StudentTodayHeader({
  userName,
  dueTodayCount,
  now,
}: StudentTodayHeaderProps) {
  const { t, locale } = useTranslation();

  const rawFormattedDate = new Intl.DateTimeFormat(bcp47(locale), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(now);
  const formattedDate = rawFormattedDate.charAt(0).toUpperCase() + rawFormattedDate.slice(1);

  const trimmedName = userName?.trim();
  const callName = trimmedName ? (trimmedName.split(/\s+/).pop() ?? trimmedName) : "";

  const greeting = callName
    ? t("myLearning.today.greeting", { name: callName })
    : t("myLearning.today.greetingNoName");

  const dueSentence =
    dueTodayCount > 0
      ? t("myLearning.today.dueTodayCount", { count: dueTodayCount })
      : t("myLearning.today.noDueToday");

  return (
    <Box component="section" sx={{ mb: 4 }}>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          fontWeight: 600,
          mb: 0.5,
        }}
      >
        {formattedDate}
      </Typography>
      <Typography
        variant="h4"
        component="h1"
        sx={{
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          color: "text.primary",
          whiteSpace: "pre-line",
          lineHeight: 1.25,
        }}
      >
        {greeting}
        {"\n"}
        {dueSentence}
      </Typography>
    </Box>
  );
}
