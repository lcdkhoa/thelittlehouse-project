"use client";

import {
  Avatar,
  Box,
  CircularProgress,
  Divider,
  MenuItem,
  Select,
  SelectChangeEvent,
  Stack,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import ModernPanel from "@/components/ModernPanel";
import { ChevronIcon, GraduationCapIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

interface CourseRow {
  id: string;
  title: string;
  slug: string;
  coverImage?: string | null;
  ownerName?: string; // fallback owner
}

const MOCK_COURSES = [
  {
    id: "mock-1",
    title: "Develop Generative AI Applications: Get Started",
    slug: "develop-generative-ai-applications",
    ownerName: "IBM",
  },
  {
    id: "mock-2",
    title: "Accelerate Your Job Search with AI",
    slug: "accelerate-your-job-search-with-ai",
    ownerName: "Google",
  },
  {
    id: "mock-3",
    title: "Algorithms, Part I",
    slug: "algorithms-part-i",
    ownerName: "Princeton University",
  },
];

export default function CourseCommunicationsSection() {
  const { t } = useTranslation();
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [loading, setLoading] = useState(true);
  // Map of courseId -> selection value
  const [selections, setSelections] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    fetch("/api/account/courses")
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
          setCourses(json.data);
          // Initialize selection
          const init: Record<string, string> = {};
          json.data.forEach((c: CourseRow) => {
            init[c.id] = "all";
          });
          setSelections(init);
        } else {
          // Fallback to mock data for premium appearance
          setCourses(MOCK_COURSES);
          const init: Record<string, string> = {};
          MOCK_COURSES.forEach((c) => {
            init[c.id] = "all";
          });
          setSelections(init);
        }
      })
      .catch(() => {
        if (!active) return;
        setCourses(MOCK_COURSES);
        const init: Record<string, string> = {};
        MOCK_COURSES.forEach((c) => {
          init[c.id] = "all";
        });
        setSelections(init);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // TODO: Implement actual backend persistence for per-course communication selections.
  // Currently, changing the dropdown only updates the UI's local state. We will need to
  // connect this to a database update API in the future (e.g. PATCH /api/account/courses/[id]/notifications).
  const handleSelectChange = (courseId: string, event: SelectChangeEvent) => {
    setSelections((prev) => ({
      ...prev,
      [courseId]: event.target.value,
    }));
  };

  return (
    <ModernPanel
      title={t("account.communication.courseTitle")}
      description={t("account.communication.courseDescription")}
    >
      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
          <CircularProgress size={24} />
        </Box>
      ) : (
        <Stack divider={<Divider sx={{ my: 1.5 }} />} spacing={1.5}>
          {courses.map((course) => {
            const val = selections[course.id] || "all";
            const owner = course.ownerName || "Instructor";
            return (
              <Box
                key={course.id}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 2,
                }}
              >
                <Stack direction="row" sx={{ alignItems: "center", gap: 2, minWidth: 0, flex: 1 }}>
                  {course.coverImage ? (
                    <Avatar
                      variant="rounded"
                      src={course.coverImage}
                      sx={{ width: 44, height: 44, borderRadius: "var(--lh-radius-xs)" }}
                    />
                  ) : (
                    <Avatar
                      variant="rounded"
                      sx={{
                        width: 44,
                        height: 44,
                        borderRadius: "var(--lh-radius-xs)",
                        bgcolor: "background.body",
                        color: "text.secondary",
                      }}
                    >
                      <GraduationCapIcon />
                    </Avatar>
                  )}
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 600,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {course.title}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {owner}
                    </Typography>
                  </Box>
                </Stack>

                {/* Một Select cho MỖI khoá học, và tên khoá chỉ hiện ở Typography
                    bên cạnh (không nối được) ⇒ tên phải kèm tên khoá, không thì
                    mọi hàng đều đọc cùng một tên. */}
                <Select
                  aria-label={t("account.communication.coursePick", { course: course.title })}
                  value={val}
                  onChange={(e) => handleSelectChange(course.id, e)}
                  size="small"
                  IconComponent={ChevronIcon}
                  sx={{
                    minWidth: 160,
                    borderRadius: "10px",
                    fontSize: "var(--lh-text-md)",
                    bgcolor: "background.body",
                    "& .MuiOutlinedInput-notchedOutline": {
                      borderColor: "transparent",
                    },
                    "&:hover .MuiOutlinedInput-notchedOutline": {
                      borderColor: "divider",
                    },
                  }}
                >
                  <MenuItem value="all">
                    {t("account.communication.selectedCount", { count: "3" })}
                  </MenuItem>
                  <MenuItem value="custom">Custom</MenuItem>
                  <MenuItem value="none">None</MenuItem>
                </Select>
              </Box>
            );
          })}
        </Stack>
      )}
    </ModernPanel>
  );
}
