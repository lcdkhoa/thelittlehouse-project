"use client";

import { Avatar, Box, Card, CardContent, Grid, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { GraduationCapIcon } from "@/components/icons";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernChip from "@/components/ModernChip";
import ModernPageContainer from "@/components/ModernPageContainer";
import { useTranslation } from "@/contexts/LocaleContext";
import { cssPosition } from "@/utils/css-safe";
import { cssUrl } from "@/utils/css-url";

/**
 * Instructor profile page body (D-147): header (avatar + name + bio — never an
 * email) and a grid of the instructor's viewer-visible courses linking to
 * their overview pages. Intentionally lighter than the catalog CourseCard.
 */

interface ProfileCourse {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  coverPosition: string | null;
  level: string;
  accentKey: string | null;
}

export default function InstructorProfileClient({
  profile,
}: {
  profile: {
    id: string;
    name: string;
    image: string | null;
    bio: string | null;
    courses: ProfileCourse[];
  };
}) {
  const { t } = useTranslation();
  const levelLabel = (lvl: string) => t(`courses.index.levels.${lvl}`);

  return (
    <ModernPageContainer tier="content">
      <ModernBreadcrumb
        items={[
          { label: t("common.home"), href: "/" },
          { label: t("courses.index.title"), href: "/courses" },
          { label: profile.name },
        ]}
        sx={{ mb: 3 }}
      />
      {/* ─── Header ─── */}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={3}
        sx={{ alignItems: { xs: "flex-start", sm: "center" }, mb: 5 }}
      >
        <Avatar src={profile.image ?? undefined} sx={{ width: 96, height: 96, fontSize: 40 }}>
          {profile.name.charAt(0).toUpperCase()}
        </Avatar>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 0.6 }}>
            {t("instructor.eyebrow")}
          </Typography>
          <Typography variant="h3" component="h1">
            {profile.name}
          </Typography>
          {profile.bio ? (
            <Typography
              variant="body1"
              color="text.secondary"
              sx={{ mt: 1.5, whiteSpace: "pre-line", maxWidth: 720 }}
            >
              {profile.bio}
            </Typography>
          ) : null}
        </Box>
      </Stack>

      {/* ─── Courses ─── */}
      <Typography variant="h5" sx={{ mb: 2 }}>
        {t("instructor.coursesTitle")}
      </Typography>
      {profile.courses.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("instructor.coursesEmpty")}
        </Typography>
      ) : (
        <Grid container spacing={3}>
          {profile.courses.map((course) => {
            const cover = cssUrl(course.coverImage);
            return (
              <Grid key={course.id} size={{ xs: 12, sm: 6, md: 4 }}>
                <Link
                  href={`/courses/${course.slug}`}
                  style={{
                    textDecoration: "none",
                    color: "inherit",
                    display: "block",
                    height: "100%",
                  }}
                >
                  <Card
                    variant="outlined"
                    sx={{
                      borderRadius: "var(--lh-radius-md)",
                      overflow: "hidden",
                      height: "100%",
                      display: "flex",
                      flexDirection: "column",
                      transition: "border-color 0.2s ease, box-shadow 0.2s ease",
                      "&:hover": { borderColor: "primary.main", boxShadow: 3 },
                    }}
                  >
                    <Box
                      sx={{
                        aspectRatio: "16/9",
                        ...(cover
                          ? {
                              backgroundImage: cover,
                              backgroundSize: "cover",
                              backgroundPosition: cssPosition(course.coverPosition) ?? "center",
                            }
                          : {
                              background: "var(--lh-media-gradient)",
                              display: "grid",
                              placeItems: "center",
                              color: "primary.main",
                            }),
                      }}
                    >
                      {!cover ? <GraduationCapIcon size={40} sx={{ opacity: 0.5 }} /> : null}
                    </Box>
                    <CardContent sx={{ flexGrow: 1 }}>
                      {course.level && course.level !== "MOI_CAP" ? (
                        <ModernChip
                          tone="neutral"
                          label={levelLabel(course.level)}
                          sx={{ mb: 1 }}
                        />
                      ) : null}
                      <Typography variant="h6" sx={{ fontSize: "var(--lh-text-lg)" }}>
                        {course.title}
                      </Typography>
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          mt: 0.5,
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
              </Grid>
            );
          })}
        </Grid>
      )}
    </ModernPageContainer>
  );
}
