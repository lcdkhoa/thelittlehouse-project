"use client";

import { DeleteOutlined } from "@mui/icons-material";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import type { Visibility } from "@prisma/client";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernDialog from "@/components/ModernDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";

interface CourseCard {
  id: string;
  title: string;
  slug: string;
  visibility: Visibility;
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
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const vis =
    course.visibility === "PUBLIC"
      ? { color: "success" as const, label: t("teach.visibility.public") }
      : course.visibility === "PRIVATE"
        ? { color: "info" as const, label: t("teach.visibility.private") }
        : { color: "warning" as const, label: t("teach.visibility.draft") };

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
      snackbar.error(e instanceof Error ? e.message : t("teach.common.genericError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <LoadingOverlay open={busy} />
      <Card elevation={1} sx={{ borderRadius: "14px", "&:hover": { boxShadow: 4 } }}>
        <CardContent>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
            <Box
              component={Link}
              href={`/teach/courses/${course.id}`}
              sx={{ flex: 1, minWidth: 0, textDecoration: "none", color: "inherit" }}
            >
              <Typography variant="h5">{course.title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                /{course.slug}
              </Typography>
            </Box>
            <Chip size="small" color={vis.color} label={vis.label} />
            <Tooltip title={t("teach.course.delete")}>
              <IconButton size="small" color="error" onClick={() => setConfirm(true)}>
                <DeleteOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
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
            <Button onClick={() => setConfirm(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button variant="contained" color="error" onClick={onDelete} disabled={busy}>
              {t("common.delete")}
            </Button>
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
