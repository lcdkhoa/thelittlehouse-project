import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { Stack, Typography } from "@mui/material";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { COURSE_CARD_SELECT } from "@/utils/get-course";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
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
    <PageContainer tier="wide">
      <PageHeader
        title={t("teach.dashboard.title")}
        subtitle={t("teach.dashboard.subtitle")}
        action={<CreateCourseButton />}
      />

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
    </PageContainer>
  );
}
