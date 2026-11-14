"use client";

import { Box, Typography } from "@mui/material";
import type { MouseEvent } from "react";
import { ArrowIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { OutlineLesson } from "./outline";

export interface PrevNextLessonsProps {
  courseId: string;
  prev: OutlineLesson | null;
  next: OutlineLesson | null;
  onNavigate: (href: string) => void;
}

const cardSx = {
  flex: "1 1 0",
  maxWidth: "48%",
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  gap: 0.5,
  p: 1.5,
  borderRadius: 1.5,
  border: 1,
  borderColor: "divider",
  bgcolor: "background.paper",
  textDecoration: "none",
  color: "text.primary",
  "&:hover": {
    borderColor: "primary.main",
    bgcolor: "action.hover",
  },
} as const;

/** Hai thẻ điều hướng Bài trước / Bài sau ở cuối giấy soạn bài. */
export default function PrevNextLessons({
  courseId,
  prev,
  next,
  onNavigate,
}: PrevNextLessonsProps) {
  const { t } = useTranslation();

  const handleLink = (href: string) => (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onNavigate(href);
  };

  const courseHref = `/teach/courses/${courseId}`;
  const prevHref = prev ? `/teach/lessons/${prev.id}` : courseHref;
  const nextHref = next ? `/teach/lessons/${next.id}` : courseHref;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "stretch",
        justifyContent: "space-between",
        gap: 2,
        mt: 4,
      }}
    >
      <Box component="a" href={prevHref} onClick={handleLink(prevHref)} sx={cardSx}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, color: "text.secondary" }}>
          <Box component="span" sx={{ display: "inline-flex", transform: "rotate(180deg)" }}>
            <ArrowIcon size={14} />
          </Box>
          <Typography variant="caption" sx={{ fontWeight: 600 }}>
            {prev ? t("teach.outline.prevLesson") : t("teach.outline.backToCourse")}
          </Typography>
        </Box>
        {prev ? (
          <Typography
            variant="body2"
            sx={{
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {prev.title}
          </Typography>
        ) : null}
      </Box>

      <Box
        component="a"
        href={nextHref}
        onClick={handleLink(nextHref)}
        sx={{ ...cardSx, alignItems: "flex-end", textAlign: "right" }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, color: "text.secondary" }}>
          <Typography variant="caption" sx={{ fontWeight: 600 }}>
            {next ? t("teach.outline.nextLesson") : t("teach.outline.backToCourse")}
          </Typography>
          <ArrowIcon size={14} />
        </Box>
        {next ? (
          <Typography
            variant="body2"
            sx={{
              fontWeight: 600,
              width: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {next.title}
          </Typography>
        ) : null}
      </Box>
    </Box>
  );
}
