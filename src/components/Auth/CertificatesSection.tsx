"use client";

import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import {
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { format } from "date-fns";
import { vi } from "date-fns/locale";
import { useEffect, useState } from "react";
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
          borderRadius: "16px",
          border: "1px solid",
          borderColor: "divider",
          textAlign: "center",
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", py: 2 }}>
          <SchoolOutlinedIcon sx={{ fontSize: 52, color: "text.secondary", mb: 2 }} />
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
            borderRadius: "16px",
            border: "1px solid",
            borderColor: "divider",
            overflow: "hidden",
          }}
        >
          <Box sx={{ px: 3, py: 2.5, bgcolor: "success.50" }}>
            <Stack sx={{ flexDirection: "row", alignItems: "center", gap: 1 }}>
              <EmojiEventsOutlinedIcon sx={{ color: "success.main" }} />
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
                  <SchoolOutlinedIcon />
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
                  <Button
                    href={`/verify/${course.code}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="text"
                    size="small"
                    sx={{ flexShrink: 0, borderRadius: "8px", textTransform: "none" }}
                  >
                    {t("account.certificates.verify")}
                  </Button>
                )}

                {/* Download button */}
                <Button
                  id={`cert-download-${course.id}`}
                  variant="contained"
                  size="small"
                  startIcon={
                    downloadingId === course.id ? (
                      <CircularProgress size={14} color="inherit" />
                    ) : (
                      <FileDownloadOutlinedIcon />
                    )
                  }
                  disabled={downloadingId === course.id}
                  onClick={() => handleDownload(course.id)}
                  sx={{ flexShrink: 0, borderRadius: "8px", textTransform: "none" }}
                >
                  {t("account.certificates.download")}
                </Button>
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
            borderRadius: "16px",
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
                  <SchoolOutlinedIcon />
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
                <Chip
                  label={t("account.certificates.inProgress")}
                  size="small"
                  variant="outlined"
                  sx={{ borderRadius: "6px", flexShrink: 0 }}
                />
              </Box>
            ))}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
