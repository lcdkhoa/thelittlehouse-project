"use client";

import { Avatar, Box, Stack, Typography } from "@mui/material";
import { formatDistanceToNow } from "date-fns";
import { vi as viLocale } from "date-fns/locale";
import Link from "next/link";
import { useState } from "react";
import { CheckCircleIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate } from "@/utils/format";
import HubLinkButton from "../../components/HubLinkButton";

export interface GradeRow {
  submissionId: string;
  studentName: string;
  studentImage: string | null;
  lessonId: string;
  lessonTitle: string;
  /** ISO. */
  submittedAt: string;
}

export interface BehindRow {
  userId: string;
  name: string;
  image: string | null;
  completed: number;
  total: number;
  percent: number;
  /** Module em đó đang dừng lại; rỗng khi khóa chưa có module nào. */
  moduleTitle: string;
}

export interface UpcomingRow {
  lessonId: string;
  title: string;
  /** ISO. */
  dueAt: string;
  submitted: number;
  totalStudents: number;
}

type Tab = "grade" | "behind";

const rowSx = {
  display: "flex",
  alignItems: "center",
  gap: 1.5,
  px: { xs: 2, sm: 2.5 },
  py: 1.25,
  borderBottom: "1px solid",
  borderColor: "divider",
  "&:last-of-type": { borderBottom: 0 },
} as const;

/**
 * "Việc của lớp này" — MỘT panel thay cho ba (Hôm nay + Cần chấm + Em tụt lại).
 *
 * Hai chip chuyển giữa hai danh sách; chân panel là link thật sang tab đã lọc sẵn.
 * Khi cả hai rỗng, panel đổi sang trạng thái "lớp đang ổn" kèm các hạn nộp sắp tới —
 * để một lớp yên ổn vẫn cho giáo viên thấy việc kế tiếp thay vì một ô trống.
 *
 * Tụt lại = % hoàn thành THẤP NHẤT trong lớp. Cố ý không phải "lâu không học": repo
 * không có căn cứ để đặt ngưỡng bao nhiêu ngày là bỏ học.
 */
export default function ClassWorkPanel({
  courseId,
  grade,
  behind,
  upcoming,
  gradeHref,
  behindHref,
  gradebookHref,
}: {
  courseId: string;
  grade: { rows: GradeRow[]; total: number };
  behind: { rows: BehindRow[]; total: number };
  upcoming: UpcomingRow[];
  gradeHref: string;
  behindHref: string;
  gradebookHref: string;
}) {
  const { t, locale } = useTranslation();
  const [tab, setTab] = useState<Tab>(() =>
    grade.total > 0 || behind.total === 0 ? "grade" : "behind",
  );

  const calm = grade.total === 0 && behind.total === 0;
  const dateLocale = locale === "vi" ? viLocale : undefined;

  return (
    <ModernPanel
      title={t("teach.hub.overview.classWork")}
      toolbar={
        calm ? undefined : (
          <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
            <ModernChip
              size="small"
              selected={tab === "grade"}
              label={t("teach.hub.inbox.chip", {
                label: t("teach.hub.overview.gradeTab"),
                count: grade.total,
              })}
              onClick={() => setTab("grade")}
              sx={{ cursor: "pointer" }}
            />
            <ModernChip
              size="small"
              selected={tab === "behind"}
              label={t("teach.hub.inbox.chip", {
                label: t("teach.hub.overview.behindTab"),
                count: behind.total,
              })}
              onClick={() => setTab("behind")}
              sx={{ cursor: "pointer" }}
            />
          </Stack>
        )
      }
      bodyPadding={false}
      sx={{
        display: "flex",
        flexDirection: "column",
        // Thân panel giãn ra để chân panel luôn nằm đáy, ngang với panel bên cạnh.
        "& > :last-child": { flex: 1, display: "flex", flexDirection: "column" },
      }}
    >
      {calm ? (
        <>
          <Box sx={{ px: { xs: 2, sm: 2.5 }, py: 3 }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                mb: 1.25,
                color: "success.dark",
                backgroundColor: (theme) =>
                  `rgba(${(theme.vars || theme).palette.success.mainChannel} / 0.14)`,
              }}
            >
              <CheckCircleIcon size={22} />
            </Box>
            <Typography
              component="h3"
              sx={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: "1.05rem" }}
            >
              {t("teach.hub.overview.calmTitle")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ maxWidth: "46ch" }}>
              {t("teach.hub.overview.calmBody")}
            </Typography>
          </Box>
          {upcoming.length > 0 ? (
            <Box sx={{ borderTop: "1px dashed", borderColor: "divider" }}>
              <Typography variant="body2" sx={{ fontWeight: 600, px: { xs: 2, sm: 2.5 }, pt: 1.5 }}>
                {t("teach.hub.overview.upcoming")}
              </Typography>
              {upcoming.map((u) => (
                <Box key={u.lessonId} sx={rowSx}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {u.title}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("teach.hub.overview.dueOn", {
                        // Cố định giờ VN: container production chạy UTC, tự format sẽ lệch ngày
                        // và lệch giữa HTML server với trình duyệt (hydration mismatch).
                        date: formatDate(u.dueAt, locale),
                      })}
                    </Typography>
                  </Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ whiteSpace: "nowrap" }}
                  >
                    {t("teach.hub.overview.submittedOf", {
                      done: u.submitted,
                      total: u.totalStudents,
                    })}
                  </Typography>
                </Box>
              ))}
            </Box>
          ) : null}
          <Stack
            direction="row"
            sx={{
              mt: "auto",
              justifyContent: "flex-end",
              px: { xs: 2, sm: 2.5 },
              py: 1.25,
              borderTop: "1px solid",
              borderColor: "divider",
            }}
          >
            <HubLinkButton href={gradebookHref} buttonVariant="secondary" size="small">
              {t("teach.hub.overview.openGradebook")}
            </HubLinkButton>
          </Stack>
        </>
      ) : (
        <>
          <Box>
            {(tab === "grade" ? grade.rows.length : behind.rows.length) === 0 ? (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ px: { xs: 2, sm: 2.5 }, py: 3 }}
              >
                {tab === "grade" ? t("teach.hub.queue.empty") : t("teach.hub.overview.behindEmpty")}
              </Typography>
            ) : tab === "grade" ? (
              grade.rows.map((r) => (
                <Box key={r.submissionId} sx={rowSx}>
                  <Avatar src={r.studentImage ?? undefined} sx={{ width: 32, height: 32 }}>
                    {r.studentName[0]?.toUpperCase()}
                  </Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {r.studentName}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      noWrap
                      sx={{ display: "block" }}
                    >
                      {r.lessonTitle}
                    </Typography>
                  </Box>
                  <Typography variant="caption" color="text.disabled" sx={{ whiteSpace: "nowrap" }}>
                    {formatDistanceToNow(new Date(r.submittedAt), {
                      addSuffix: true,
                      locale: dateLocale,
                    })}
                  </Typography>
                  <ModernButton
                    component={Link}
                    href={`/teach/classroom/${courseId}/lessons/${r.lessonId}?submission=${r.submissionId}`}
                    size="small"
                    buttonVariant="secondary"
                  >
                    {t("teach.hub.queue.grade")}
                  </ModernButton>
                </Box>
              ))
            ) : (
              behind.rows.map((r) => (
                <Box
                  key={r.userId}
                  component={Link}
                  href={`/teach/classroom/${courseId}/students/${r.userId}`}
                  sx={{
                    ...rowSx,
                    textDecoration: "none",
                    color: "inherit",
                    "&:hover": { backgroundColor: "action.hover" },
                    "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
                  }}
                >
                  <Avatar src={r.image ?? undefined} sx={{ width: 32, height: 32 }}>
                    {r.name[0]?.toUpperCase()}
                  </Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {r.name}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      noWrap
                      sx={{ display: "block" }}
                    >
                      {t("teach.hub.overview.behindSub", {
                        completed: r.completed,
                        total: r.total,
                        module: r.moduleTitle,
                      })}
                    </Typography>
                  </Box>
                  <ModernChip size="small" tone="warning" label={`${r.percent}%`} />
                </Box>
              ))
            )}
          </Box>
          <Stack
            direction="row"
            sx={{
              mt: "auto",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              px: { xs: 2, sm: 2.5 },
              py: 1.25,
              borderTop: "1px solid",
              borderColor: "divider",
            }}
          >
            <Typography variant="caption" color="text.secondary">
              {tab === "grade"
                ? t("teach.hub.queue.oldestFirst")
                : t("teach.hub.overview.lowestFirst")}
            </Typography>
            <HubLinkButton
              href={tab === "grade" ? gradeHref : behindHref}
              buttonVariant="primary"
              size="small"
            >
              {tab === "grade"
                ? t("teach.hub.overview.viewAllGrade", { count: grade.total })
                : t("teach.hub.overview.viewAllBehind", { count: behind.total })}
            </HubLinkButton>
          </Stack>
        </>
      )}
    </ModernPanel>
  );
}
