import { Prisma } from "@prisma/client";
import { Box, Card, CardContent, Chip, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { COURSE_CARD_SELECT } from "@/utils/get-course";
import { getT } from "@/i18n/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function CoursesIndexPage() {
  const t = await getT();
  const user = await getCurrentUser();

  let where: Prisma.CourseWhereInput;
  if (user?.role === "admin") where = {};
  else if (user) where = { OR: [{ published: true }, { ownerId: user.id }] };
  else where = { published: true };

  const courses = await prisma.course.findMany({
    where,
    select: COURSE_CARD_SELECT,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  return (
    <Box sx={{ maxWidth: 1080, mx: "auto", px: { xs: 2, md: 3 }, py: 6 }}>
      <Typography variant="h2" sx={{ mb: 1 }}>
        {t("courses.index.title")}
      </Typography>
      <Typography variant="subtitle1" color="text.secondary" sx={{ mb: 4 }}>
        {t("courses.index.subtitle")}
      </Typography>

      {courses.length === 0 ? (
        <Typography variant="body1" color="text.secondary">
          {t("courses.index.empty")}
        </Typography>
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 3,
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "1fr 1fr 1fr" },
          }}
        >
          {courses.map((course) => {
            const isDraft = !course.published;
            return (
              <Link
                key={course.id}
                href={`/courses/${course.slug}`}
                style={{ textDecoration: "none" }}
              >
                <Card
                  elevation={1}
                  sx={{
                    borderRadius: "16px",
                    overflow: "hidden",
                    height: "100%",
                    transition: "box-shadow 0.2s ease, transform 0.2s ease",
                    "&:hover": { boxShadow: 6, transform: "translateY(-2px)" },
                  }}
                >
                  {course.coverImage ? (
                    <Box
                      sx={{
                        height: 140,
                        backgroundImage: `url(${course.coverImage})`,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }}
                    />
                  ) : (
                    <Box sx={{ height: 140, bgcolor: "background.body" }} />
                  )}
                  <CardContent>
                    <Stack
                      direction="row"
                      sx={{ alignItems: "center", gap: 1, mb: 1, flexWrap: "wrap" }}
                    >
                      {course.category ? (
                        <Chip size="small" label={course.category} variant="outlined" />
                      ) : null}
                      {isDraft ? (
                        <Chip size="small" color="warning" label={t("courses.draft")} />
                      ) : null}
                    </Stack>
                    <Typography variant="h5" sx={{ mb: 0.5 }}>
                      {course.title}
                    </Typography>
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {course.excerpt}
                    </Typography>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </Box>
      )}
    </Box>
  );
}
