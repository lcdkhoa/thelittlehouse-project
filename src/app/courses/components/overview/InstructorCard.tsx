"use client";

import { Avatar, Paper, Stack, Typography } from "@mui/material";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

/**
 * Sidebar instructor card (D-147): name + avatar + bio teaser, linking to the
 * public /instructor/[id] profile. Never shows an email.
 */
export default function InstructorCard({
  instructor,
}: {
  instructor: { id: string; name: string; image: string | null; bio: string | null };
}) {
  const { t } = useTranslation();
  return (
    <Paper variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px`, p: 2.5 }}>
      <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 0.6 }}>
        {t("courses.overview.instructorTitle")}
      </Typography>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mt: 1 }}>
        <Avatar src={instructor.image ?? undefined} sx={{ width: 48, height: 48 }}>
          {instructor.name.charAt(0).toUpperCase()}
        </Avatar>
        <Typography variant="h6" sx={{ fontSize: "1rem", minWidth: 0 }}>
          {instructor.name}
        </Typography>
      </Stack>
      {instructor.bio ? (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            mt: 1.5,
            display: "-webkit-box",
            WebkitLineClamp: 3,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {instructor.bio}
        </Typography>
      ) : null}
      <ModernButton
        component={Link}
        href={`/instructor/${instructor.id}`}
        buttonVariant="secondary"
        size="small"
        withArrow
        sx={{ mt: 1.5 }}
      >
        {t("courses.overview.viewProfile")}
      </ModernButton>
    </Paper>
  );
}
