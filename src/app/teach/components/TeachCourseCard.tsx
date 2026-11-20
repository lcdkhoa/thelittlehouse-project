"use client";

import { Box, Card, CardContent, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import type { Visibility } from "@prisma/client";
import { format } from "date-fns";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernButton from "@/components/ModernButton";
import ModernChip, { type ChipTone } from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import { BookOpenIcon, EyeIcon, StackIcon, TrashIcon, UsersIcon } from "@/components/icons";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useAuth } from "@/contexts/AuthContext";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import { cssUrl } from "@/utils/css-url";

interface CourseCard {
  id: string;
  title: string;
  slug: string;
  visibility: Visibility;
  coverImage: string | null;
  /** ISO string (serialized by the server page). */
  updatedAt: string;
  students: number;
  modules: number;
  ownerId?: string | null;
}

/**
 * One course row on the teacher dashboard. The card links to the course editor;
 * the delete button opens an inline confirm (stopping the link navigation) and
 * calls DELETE /api/courses/[id] (cascades modules/lessons), then refreshes.
 */
export default function TeachCourseCard({ course }: { course: CourseCard }) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { user } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const isOwner = user?.role === "admin" || !course.ownerId || course.ownerId === user?.id;

  const cover = cssUrl(course.coverImage);
  const vis: { tone: ChipTone; label: string } =
    course.visibility === "PUBLIC"
      ? { tone: "success", label: t("teach.visibility.public") }
      : course.visibility === "PRIVATE"
        ? { tone: "info", label: t("teach.visibility.private") }
        : { tone: "warning", label: t("teach.visibility.draft") };

  const onDelete = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/courses/${course.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.common.requestFailed"));
      snackbar.success(t("teach.course.deleted"));
      setConfirm(false);
      router.refresh();
    } catch (e) {
      snackbar.error(serverErrorMessage(t, e, t("teach.common.genericError")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <LoadingOverlay open={busy} />
      <Card
        elevation={1}
        sx={{
          borderRadius: "var(--lh-radius-md)",
          transition: "transform .12s ease, box-shadow .12s ease",
          "@media (hover: hover)": {
            "&:hover": { transform: "translateY(-2px)", boxShadow: 4 },
          },
        }}
      >
        <CardContent>
          <Stack direction="row" sx={{ alignItems: "center", gap: 2, flexWrap: "wrap" }}>
            {/* Cover thumbnail (media gradient placeholder when absent). */}
            <Box
              component={Link}
              href={`/teach/courses/${course.id}`}
              sx={{
                width: 96,
                height: 54,
                flexShrink: 0,
                borderRadius: "var(--lh-radius-xs)",
                overflow: "hidden",
                display: { xs: "none", sm: "block" },
                ...(cover
                  ? {
                      backgroundImage: cover,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : {
                      background: "var(--lh-media-gradient)",
                      display: { xs: "none", sm: "grid" },
                      placeItems: "center",
                      color: "primary.main",
                    }),
              }}
            >
              {!cover ? <BookOpenIcon size={22} sx={{ opacity: 0.5 }} /> : null}
            </Box>

            <Box
              component={Link}
              href={`/teach/courses/${course.id}`}
              sx={{ flex: 1, minWidth: 0, textDecoration: "none", color: "inherit" }}
            >
              <Typography variant="h5" sx={{ fontSize: "1.05rem" }}>
                {course.title}
              </Typography>
              <Stack
                direction="row"
                sx={{ mt: 0.5, gap: 2, flexWrap: "wrap", alignItems: "center" }}
              >
                <Stack
                  direction="row"
                  sx={{ gap: 0.5, alignItems: "center", color: "text.secondary" }}
                >
                  <UsersIcon size={15} />
                  <Typography variant="caption">
                    {t("teach.course.studentsCount", { n: course.students })}
                  </Typography>
                </Stack>
                <Stack
                  direction="row"
                  sx={{ gap: 0.5, alignItems: "center", color: "text.secondary" }}
                >
                  <StackIcon size={15} />
                  <Typography variant="caption">
                    {t("courses.index.modulesCount", { n: course.modules })}
                  </Typography>
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {t("teach.course.updatedOn", {
                    date: format(new Date(course.updatedAt), "dd/MM/yyyy"),
                  })}
                </Typography>
              </Stack>
            </Box>
            {!isOwner ? (
              <ModernChip tone="son" label={t("teach.classroom.coTeachers.badge")} />
            ) : null}
            <ModernChip tone={vis.tone} label={vis.label} />
            <Tooltip title={t("teach.course.preview")}>
              <IconButton
                size="small"
                component={Link}
                href={`/courses/${course.slug}/learn?preview=1`}
                aria-label={t("teach.course.preview")}
              >
                <EyeIcon size={18} />
              </IconButton>
            </Tooltip>
            {isOwner ? (
              <Tooltip title={t("teach.course.delete")}>
                <IconButton
                  size="small"
                  color="error"
                  aria-label={t("teach.course.delete")}
                  onClick={() => setConfirm(true)}
                >
                  <TrashIcon size={18} />
                </IconButton>
              </Tooltip>
            ) : null}
          </Stack>
        </CardContent>
      </Card>

      <ModernDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        maxWidth="xs"
        title={t("teach.confirmDelete.title")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setConfirm(false)} disabled={busy}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton
              buttonVariant="son"
              onClick={onDelete}
              loading={busy}
              sx={(theme) => ({
                backgroundColor: theme.palette.error.main,
                color: theme.palette.error.contrastText,
                "&:hover": { backgroundColor: theme.palette.error.dark },
              })}
            >
              {t("common.delete")}
            </ModernButton>
          </>
        }
      >
        <Typography variant="body2">
          {t("teach.course.deleteConfirm", { title: course.title })}
        </Typography>
      </ModernDialog>
    </>
  );
}
