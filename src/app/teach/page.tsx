import { Prisma } from "@prisma/client";
import { Box, Button, Card, CardContent, Chip, Stack, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { prisma } from "@/lib/prisma";
import { COURSE_CARD_SELECT } from "@/utils/get-course";
import { HOME } from "@/configs/constants";
import CreateCourseButton from "./components/CreateCourseButton";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function TeachDashboard() {
  const user = await getCurrentUser();
  const t = await getT();
  // Layout guard guarantees a teacher/admin; admins see all courses.
  const where: Prisma.CourseWhereInput = user?.role === "admin" ? {} : { ownerId: user?.id };
  const courses = await prisma.course.findMany({
    where,
    select: COURSE_CARD_SELECT,
    orderBy: [{ updatedAt: "desc" }],
  });

  return (
    <Box sx={{ maxWidth: 1080, mx: "auto", px: { xs: 2, md: 3 }, py: 6 }}>
      <Box sx={{ mb: 2 }}>
        <Link href={HOME} style={{ textDecoration: "none" }}>
          <Button
            startIcon={<ArrowBackIcon />}
            sx={{ color: "text.secondary", ml: -1 }}
            tabIndex={-1}
          >
            {t("common.backToHome")}
          </Button>
        </Link>
      </Box>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          justifyContent: "space-between",
          mb: 4,
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h2">{t("teach.dashboard.title")}</Typography>
          <Typography variant="subtitle1" color="text.secondary">
            {t("teach.dashboard.subtitle")}
          </Typography>
        </Box>
        <CreateCourseButton />
      </Stack>

      {courses.length === 0 ? (
        <Typography variant="body1" color="text.secondary">
          {t("teach.dashboard.empty")}
        </Typography>
      ) : (
        <Stack spacing={2}>
          {courses.map((course: Prisma.CourseGetPayload<{ select: typeof COURSE_CARD_SELECT }>) => (
            <Link
              key={course.id}
              href={`/teach/courses/${course.id}`}
              style={{ textDecoration: "none" }}
            >
              <Card elevation={1} sx={{ borderRadius: "14px", "&:hover": { boxShadow: 4 } }}>
                <CardContent>
                  <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
                    <Typography variant="h5" sx={{ flex: 1 }}>
                      {course.title}
                    </Typography>
                    <Chip
                      size="small"
                      color={course.published ? "success" : "warning"}
                      label={course.published ? t("teach.dashboard.published") : t("teach.dashboard.draft")}
                    />
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    /{course.slug}
                  </Typography>
                </CardContent>
              </Card>
            </Link>
          ))}
        </Stack>
      )}
    </Box>
  );
}
