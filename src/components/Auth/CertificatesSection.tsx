"use client";

import { Avatar, Box, CircularProgress, Divider, Paper, Stack, Typography } from "@mui/material";
import { format } from "date-fns";
import { vi } from "date-fns/locale";
import { useEffect, useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { MedalIcon, DownloadIcon, GraduationCapIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

interface EnrolledCourse {
  id: string;
  title: string;
  slug: string;
  coverImage: string | null;
  excerpt: string;
  code: string | null;
  issuedAt: string | null;
  revoked: boolean;
  enrolledAt: string;
}

/**
 * Certificates list (reused by the My Learning → Certificates tab).
 *
 * Shows every course the user is enrolled in. Courses with an issued certificate
 * display a "Download" button that fetches a 1-hour presigned R2 URL and opens
 * it in a new tab. Courses still in progress are listed with a "Chưa hoàn thành"
 * chip so the learner can see what's left to do — pass `earnedOnly` to hide that
 * section (e.g. when the In Progress list already lives elsewhere on the page).
 */
export default function CertificatesSection({ earnedOnly = false }: { earnedOnly?: boolean } = {}) {
  const { t } = useTranslation();
  const [courses, setCourses] = useState<EnrolledCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/account/courses")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.data)) setCourses(data.data);
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleDownload(courseId: string) {
    setDownloadingId(courseId);
    try {
      const res = await fetch(`/api/account/certs/${courseId}`);
      const json = await res.json();
      if (json.data?.url) {
        // Open the presigned URL — browser will trigger the PDF download.
        window.open(json.data.url, "_blank", "noopener,noreferrer");
      }
    } catch {
      // Silent — user can retry
    } finally {
      setDownloadingId(null);
    }
  }

  const earned = courses.filter((c) => c.code !== null);
  const inProgress = courses.filter((c) => c.code === null);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress size={32} />
      </Box>
    );
  }

  if (earnedOnly ? earned.length === 0 : courses.length === 0) {
    return (
      <Paper
        elevation={1}
        sx={{
          p: 3,
          borderRadius: "var(--lh-radius-md)",
          border: "1px solid",
          borderColor: "divider",
          textAlign: "center",
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", py: 2 }}>
          <GraduationCapIcon size={52} sx={{ color: "text.secondary", mb: 2 }} />
          <Typography variant="h6" sx={{ mb: 1, fontWeight: 700 }}>
            {t("account.certificates.emptyTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 380, mx: "auto" }}>
            {t("account.certificates.emptyBody")}
          </Typography>
        </Box>
      </Paper>
    );
  }

  return (
    <Stack spacing={3}>
      {/* Earned certificates */}
      {earned.length > 0 && (
        <Paper
          elevation={0}
          sx={{
            borderRadius: "var(--lh-radius-md)",
            border: "1px solid",
            borderColor: "divider",
            overflow: "hidden",
          }}
        >
          <Box sx={{ px: 3, py: 2.5, bgcolor: "success.50" }}>
            <Stack sx={{ flexDirection: "row", alignItems: "center", gap: 1 }}>
              <MedalIcon size={22} sx={{ color: "success.main" }} />
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "success.main" }}>
                {t("account.certificates.earnedTitle")} ({earned.length})
              </Typography>
            </Stack>
          </Box>
          <Divider />
          <Stack divider={<Divider />}>
            {earned.map((course) => (
              <Box
                key={course.id}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                  px: 3,
                  py: 2,
                  transition: "background 0.15s",
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                {/* Thumbnail */}
                <Avatar
                  src={course.coverImage ?? undefined}
                  variant="rounded"
                  sx={{ width: 52, height: 52, flexShrink: 0 }}
                >
                  <GraduationCapIcon />
                </Avatar>

                {/* Info */}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body1"
                    sx={{
                      fontWeight: 600,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {course.title}
                  </Typography>
                  {course.issuedAt && (
                    <Typography variant="caption" color="text.secondary">
                      {t("account.certificates.issuedOn")}{" "}
                      {format(new Date(course.issuedAt), "dd MMMM yyyy", { locale: vi })}
                    </Typography>
                  )}
                </Box>

                {/* Verify link */}
                {course.code && (
                  <ModernButton
                    href={`/verify/${course.code}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    buttonVariant="ghost"
                    size="small"
                    sx={{ flexShrink: 0 }}
                  >
                    {t("account.certificates.verify")}
                  </ModernButton>
                )}

                {/* Download button */}
                <ModernButton
                  id={`cert-download-${course.id}`}
                  buttonVariant="primary"
                  size="small"
                  startIcon={
                    downloadingId === course.id ? (
                      <CircularProgress size={14} color="inherit" />
                    ) : (
                      <DownloadIcon size={16} />
                    )
                  }
                  disabled={downloadingId === course.id}
                  onClick={() => handleDownload(course.id)}
                  sx={{ flexShrink: 0 }}
                >
                  {t("account.certificates.download")}
                </ModernButton>
              </Box>
            ))}
          </Stack>
        </Paper>
      )}

      {/* Courses still in progress */}
      {!earnedOnly && inProgress.length > 0 && (
        <Paper
          elevation={0}
          sx={{
            borderRadius: "var(--lh-radius-md)",
            border: "1px solid",
            borderColor: "divider",
            overflow: "hidden",
          }}
        >
          <Box sx={{ px: 3, py: 2.5 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "text.secondary" }}>
              {t("account.certificates.inProgressTitle")} ({inProgress.length})
            </Typography>
          </Box>
          <Divider />
          <Stack divider={<Divider />}>
            {inProgress.map((course) => (
              <Box
                key={course.id}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                  px: 3,
                  py: 2,
                }}
              >
                <Avatar
                  src={course.coverImage ?? undefined}
                  variant="rounded"
                  sx={{ width: 52, height: 52, flexShrink: 0, opacity: 0.65 }}
                >
                  <GraduationCapIcon />
                </Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body1"
                    sx={{
                      fontWeight: 600,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      color: "text.secondary",
                    }}
                  >
                    {course.title}
                  </Typography>
                </Box>
                <ModernChip
                  tone="neutral"
                  label={t("account.certificates.inProgress")}
                  sx={{ flexShrink: 0 }}
                />
              </Box>
            ))}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
