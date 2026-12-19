import { notFound } from "next/navigation";
import { Avatar, Box, Stack, Typography } from "@mui/material";
import { format } from "date-fns";
import { getStudentDetail } from "@/lib/teacher-hub";
import { getT } from "@/i18n/server";
import ModernAlert from "@/components/ModernAlert";
import RemoveStudentButton from "../RemoveStudentButton";
import ModernStatStrip, { Stat } from "@/components/ModernStatStrip";
import { ChartBarIcon, ClipboardCheckIcon, ClockIcon, GradeIcon } from "@/components/icons";
import { requireClassroomAccess } from "../../access";
import StudentItemsTable from "./StudentItemsTable";
import StudentJourney from "./StudentJourney";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Chi tiết một học sinh — trục "em này đang ở đâu".
 *
 * Riêng tư: chỉ dữ liệu trong phạm vi khóa đang mở (xem `getStudentDetail`).
 */
export default async function ClassroomStudentPage({
  params,
}: {
  params: Promise<{ courseId: string; userId: string }>;
}) {
  const { courseId, userId } = await params;
  const { course } = await requireClassroomAccess(courseId);
  const t = await getT();

  const detail = await getStudentDetail(courseId, userId);
  // Không ghi danh lớp này ⇒ 404, không phải trang rỗng: đây là dữ liệu của một
  // người cụ thể, hiện khung trống sẽ ngụ ý "em ấy chưa làm gì".
  if (!detail) notFound();

  const progressPercent =
    detail.totalLessons > 0 ? Math.round((detail.completed / detail.totalLessons) * 100) : 0;

  return (
    <>
      {detail.leftCourse ? (
        <ModernAlert severity="info" sx={{ mb: 2 }}>
          {t("teach.hub.student.leftCourse")}
        </ModernAlert>
      ) : null}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 2, mb: 3 }}
      >
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.75, minWidth: 0 }}>
          <Avatar src={detail.user.image ?? undefined} sx={{ width: 48, height: 48 }}>
            {detail.user.name[0]?.toUpperCase()}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h5">{detail.user.name}</Typography>
            <Typography variant="body2" color="text.secondary">
              {detail.user.email} ·{" "}
              {t("teach.hub.student.joinedAt", {
                date: format(detail.enrolledAt, "dd/MM/yyyy"),
              })}
            </Typography>
          </Box>
        </Stack>
        {detail.leftCourse ? null : (
          <RemoveStudentButton
            courseId={courseId}
            studentId={detail.user.id}
            studentName={detail.user.name}
            courseTitle={course.title}
            label={t("teach.hub.student.removeFromClass")}
            redirectTo={`/teach/classroom/${courseId}/students`}
          />
        )}
      </Stack>

      <ModernStatStrip>
        <Stat
          icon={<ChartBarIcon size={20} />}
          value={`${progressPercent}%`}
          label={t("teach.hub.student.progressStat", {
            completed: detail.completed,
            total: detail.totalLessons,
          })}
          palette="primary"
        />
        <Stat
          icon={<GradeIcon size={20} />}
          value={detail.avgPercent != null ? `${detail.avgPercent}%` : "—"}
          label={t("teach.hub.overview.avgScore")}
          palette="info"
        />
        <Stat
          icon={<ClipboardCheckIcon size={20} />}
          value={detail.pendingForTeacher}
          label={t("teach.hub.student.pendingStat")}
          palette="error"
        />
        <Stat
          icon={<ClockIcon size={20} />}
          value={detail.overdueMissing}
          label={t("teach.hub.student.overdueStat")}
          palette="warning"
        />
      </ModernStatStrip>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1.65fr 1fr" },
          gap: 2,
          alignItems: "start",
        }}
      >
        <StudentItemsTable courseId={courseId} userId={detail.user.id} items={detail.items} />
        <StudentJourney
          modules={detail.modules}
          completed={detail.completed}
          total={detail.totalLessons}
        />
      </Box>
    </>
  );
}
