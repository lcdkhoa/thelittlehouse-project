"use client";

import {
  Avatar,
  Box,
  Card,
  CardContent,
  IconButton,
  LinearProgress,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useMemo, useState } from "react";
import {
  BookOpenIcon,
  CheckCircleIcon,
  GraduationCapIcon,
  MoreVertIcon,
  UserMinusIcon,
} from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import UnenrollDialog from "@/components/UnenrollDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { computeCourseProgress } from "@/utils/course-progress";
import type { SerializedEnrollment } from "../data";

interface CourseListProps {
  enrollments: SerializedEnrollment[];
  completedLessonIds: string[];
  emptyText: string;
  ctaLabel: string;
}

/** List of enrolled-course rows (Coursera "My Learning" layout) shared by the
 *  In Progress and Completed sub-routes. */
export default function CourseList({
  enrollments,
  completedLessonIds,
  emptyText,
  ctaLabel,
}: CourseListProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);
  // Card ⋮ menu + unenroll confirm (D-150). One menu/dialog instance for the
  // whole list, targeting whichever course was clicked.
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [menuCourse, setMenuCourse] = useState<{ id: string; title: string } | null>(null);
  const [unenrollOpen, setUnenrollOpen] = useState(false);

  if (enrollments.length === 0) {
    return <ModernEmptyState icon={<GraduationCapIcon size={32} />} description={emptyText} />;
  }

  return (
    <Stack spacing={2}>
      {enrollments.map((e) => {
        const progress = computeCourseProgress(e.course.modules, completedSet);
        const done = progress.total > 0 && progress.percent === 100;
        return (
          <Card
            key={e.course.id}
            elevation={0}
            sx={{
              borderRadius: "var(--lh-radius-md)",
              border: "1px solid",
              borderColor: "divider",
              transition: "border-color 0.2s, box-shadow 0.2s",
              "&:hover": { borderColor: "primary.main", boxShadow: 2 },
            }}
          >
            <CardContent sx={{ p: 2.5 }}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                sx={{ alignItems: { sm: "center" }, gap: 2 }}
              >
                <Avatar
                  src={e.course.coverImage ?? undefined}
                  variant="rounded"
                  sx={{
                    width: 64,
                    height: 64,
                    flexShrink: 0,
                    borderRadius: "var(--lh-radius-sm)",
                    bgcolor: "action.hover",
                    color: "primary.main",
                  }}
                >
                  <GraduationCapIcon size={30} />
                </Avatar>

                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", mb: 0.25 }}
                  >
                    {e.course.owner?.name || t("courses.index.title")}
                  </Typography>
                  <Typography
                    variant="h6"
                    sx={{ fontSize: "var(--lh-text-lg)", fontWeight: 700, mb: 1 }}
                  >
                    {e.course.title}
                  </Typography>
                  {e.class ? (
                    <Stack
                      direction="row"
                      spacing={0.75}
                      sx={{ mb: 1, flexWrap: "wrap", gap: 0.75 }}
                    >
                      <ModernChip
                        size="small"
                        tone={e.class.kind === "MANAGED" ? "brand" : "neutral"}
                        label={
                          e.class.kind === "MANAGED" ? e.class.title : t("myLearning.selfPaced")
                        }
                      />
                      {e.class.status === "ENDED" ? (
                        <ModernChip
                          size="small"
                          tone="warning"
                          label={t("myLearning.classEnded")}
                        />
                      ) : null}
                    </Stack>
                  ) : null}
                  {e.class?.kind === "OPEN" ? (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: "block", mb: 1 }}
                    >
                      {t("myLearning.selfPacedNoCert")}
                    </Typography>
                  ) : null}
                  {done ? (
                    <Stack
                      direction="row"
                      spacing={0.75}
                      sx={{ alignItems: "center", color: "success.main" }}
                    >
                      <CheckCircleIcon size={16} />
                      <Typography variant="caption" sx={{ fontWeight: 700 }}>
                        {t("courses.index.completed")}
                      </Typography>
                    </Stack>
                  ) : (
                    <Box>
                      <Stack
                        direction="row"
                        sx={{ justifyContent: "space-between", mb: 0.5, maxWidth: 360 }}
                      >
                        <Stack
                          direction="row"
                          spacing={0.5}
                          sx={{ alignItems: "center", color: "text.secondary" }}
                        >
                          <BookOpenIcon size={15} />
                          <Typography variant="caption">
                            {t("courses.player.progressCount", {
                              completed: progress.completed,
                              total: progress.total,
                            })}
                          </Typography>
                        </Stack>
                        <Typography variant="caption" color="primary.main" sx={{ fontWeight: 700 }}>
                          {progress.percent}%
                        </Typography>
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={progress.percent}
                        sx={{ height: 5, borderRadius: 3, maxWidth: 360 }}
                      />
                    </Box>
                  )}
                </Box>

                <ModernButton
                  component={Link}
                  href={`/courses/${e.course.slug}/learn${
                    e.lastLessonId ? `?lesson=${e.lastLessonId}` : ""
                  }`}
                  buttonVariant={done ? "secondary" : "primary"}
                  withArrow={!done}
                  sx={{ flexShrink: 0 }}
                >
                  {ctaLabel}
                </ModernButton>
                {/* Unenroll only while eligible — canUnenroll is server-computed
                    with the exact DELETE-guard rule (D-151). */}
                {e.canUnenroll ? (
                  <IconButton
                    size="small"
                    aria-label={t("courses.unenroll.cta")}
                    onClick={(ev) => {
                      setMenuCourse({ id: e.course.id, title: e.course.title });
                      setMenuAnchor(ev.currentTarget);
                    }}
                    sx={{ flexShrink: 0, alignSelf: { xs: "flex-end", sm: "center" } }}
                  >
                    <MoreVertIcon size={20} />
                  </IconButton>
                ) : null}
              </Stack>
            </CardContent>
          </Card>
        );
      })}

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        <MenuItem
          onClick={() => {
            setMenuAnchor(null);
            setUnenrollOpen(true);
          }}
        >
          <ListItemIcon>
            <UserMinusIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("courses.unenroll.cta")}</ListItemText>
        </MenuItem>
      </Menu>
      {menuCourse ? (
        <UnenrollDialog
          courseId={menuCourse.id}
          courseTitle={menuCourse.title}
          open={unenrollOpen}
          onClose={() => setUnenrollOpen(false)}
          onUnenrolled={() => router.refresh()}
        />
      ) : null}
    </Stack>
  );
}
