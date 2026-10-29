"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernPanel from "@/components/ModernPanel";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { formatDate } from "@/utils/format";
import ClassOverrideDialog from "./ClassOverrideDialog";
import type { ScheduleRowDto } from "./schedule-types";

export default function ClassScheduleView({
  classId,
  status,
  rows,
}: {
  classId: string;
  status: "ACTIVE" | "ENDED";
  rows: ScheduleRowDto[];
}) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [editing, setEditing] = useState<ScheduleRowDto | null>(null);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [days, setDays] = useState("");
  const [shifting, setShifting] = useState(false);
  const { formError, formErrorProps, fieldProps, submit, reset } = useFormErrors({
    t,
    idPrefix: "class-shift",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.class.requestFailed"), system: t("teach.class.requestFailed") },
  });
  const editable = status === "ACTIVE";

  const date = (iso: string) => formatDate(iso, locale, { withTime: true });
  const windowText = (from: string | null, until: string | null) =>
    !from && !until
      ? t("teach.class.schedule.alwaysOpen")
      : [
          from ? t("teach.class.schedule.from", { date: date(from) }) : null,
          until ? t("teach.class.schedule.until", { date: date(until) }) : null,
        ]
          .filter(Boolean)
          .join(" · ");
  const dueText = (dueAt: string | null) =>
    dueAt ? t("teach.class.schedule.due", { date: date(dueAt) }) : t("teach.class.schedule.noDue");
  const passwordText = (has: boolean) =>
    has ? t("teach.class.schedule.passwordOn") : t("teach.class.schedule.passwordOff");

  const courseText = (r: ScheduleRowDto) =>
    [
      windowText(r.course.availableFrom, r.course.availableUntil),
      r.isAssignment ? dueText(r.course.dueAt) : null,
      r.course.hasPassword ? passwordText(true) : null,
    ]
      .filter(Boolean)
      .join(" · ");

  const classText = (r: ScheduleRowDto) => {
    const o = r.override;
    const parts = [
      o?.windowSet ? windowText(o.availableFrom, o.availableUntil) : null,
      o?.dueSet ? dueText(o.dueAt) : null,
      o?.passwordSet ? passwordText(o.hasPassword) : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : t("teach.class.schedule.followCourse");
  };

  const columns: ModernTableColumn<ScheduleRowDto>[] = [
    {
      key: "item",
      title: t("teach.class.schedule.colItem"),
      renderFn: (r) => (
        <Typography
          variant="body2"
          sx={{ pl: r.depth * 2, fontWeight: r.scope === "module" ? 700 : 400 }}
        >
          {r.title}
        </Typography>
      ),
    },
    {
      key: "course",
      title: t("teach.class.schedule.colCourse"),
      renderFn: (r) => (
        <Typography variant="body2" color="text.secondary">
          {courseText(r)}
        </Typography>
      ),
    },
    {
      key: "class",
      title: t("teach.class.schedule.colClass"),
      renderFn: (r) => (
        <Typography variant="body2" sx={{ fontWeight: r.override ? 600 : 400 }}>
          {classText(r)}
        </Typography>
      ),
    },
    ...(editable
      ? ([
          {
            key: "action",
            title: "",
            align: "right" as const,
            renderFn: (r: ScheduleRowDto) => (
              <ModernButton size="small" buttonVariant="ghost" onClick={() => setEditing(r)}>
                {t("teach.class.schedule.edit")}
              </ModernButton>
            ),
          },
        ] as ModernTableColumn<ScheduleRowDto>[])
      : []),
  ];

  const shift = async () => {
    setShifting(true);
    try {
      const result = await submit<{ updated: number }>(() =>
        apiFetch(`/api/classes/${classId}/schedule/shift`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ days: Number(days) }),
        }),
      );
      if (result.ok) {
        snackbar.success(t("teach.class.schedule.shiftDone", { count: result.data?.updated ?? 0 }));
        setShiftOpen(false);
        setDays("");
        router.refresh();
      }
    } finally {
      setShifting(false);
    }
  };

  return (
    <Stack spacing={2}>
      {!editable ? (
        <ModernAlert severity="info">{t("teach.class.schedule.endedReadonly")}</ModernAlert>
      ) : null}
      <ModernPanel
        title={t("teach.hub.tabs.schedule")}
        action={
          editable ? (
            <ModernButton size="small" buttonVariant="secondary" onClick={() => setShiftOpen(true)}>
              {t("teach.class.schedule.shift")}
            </ModernButton>
          ) : null
        }
        bodyPadding={false}
      >
        <ModernTable columns={columns} data={rows} rowKey="id" paginated={false} flush />
      </ModernPanel>

      {editing ? (
        <ClassOverrideDialog
          open
          onClose={() => setEditing(null)}
          classId={classId}
          row={editing}
        />
      ) : null}

      <ModernDialog
        open={shiftOpen}
        onClose={shifting ? () => {} : () => setShiftOpen(false)}
        title={t("teach.class.schedule.shiftTitle")}
        maxWidth="sm"
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              disabled={shifting}
              onClick={() => setShiftOpen(false)}
            >
              {t("common.cancel")}
            </ModernButton>
            <ModernButton loading={shifting} loadingPosition="start" onClick={shift}>
              {shifting
                ? t("teach.class.schedule.shifting")
                : t("teach.class.schedule.shiftConfirm")}
            </ModernButton>
          </>
        }
      >
        <Stack spacing={2}>
          {formError ? (
            <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
              {formError}
            </ModernAlert>
          ) : null}
          <Typography variant="body2" color="text.secondary">
            {t("teach.class.schedule.shiftIntro")}
          </Typography>
          <Box sx={{ maxWidth: 240 }}>
            <ModernTextField
              type="number"
              label={t("teach.class.schedule.shiftDays")}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              fullWidth
              size="small"
              disabled={shifting}
              {...fieldProps("days")}
            />
          </Box>
        </Stack>
      </ModernDialog>
    </Stack>
  );
}
