import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { Box, Button, Stack, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { COURSE_CARD_SELECT } from "@/utils/get-course";
import { HOME } from "@/configs/constants";
import CreateCourseButton from "./components/CreateCourseButton";
import TeachCourseCard from "./components/TeachCourseCard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.dashboard.title");
}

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
            <TeachCourseCard
              key={course.id}
              course={{
                id: course.id,
                title: course.title,
                slug: course.slug,
                visibility: course.visibility,
              }}
            />
          ))}
        </Stack>
      )}
    </Box>
  );
}
