"use client";

import { Stack, Typography } from "@mui/material";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTabs from "@/components/ModernTabs";
import { useTranslation } from "@/contexts/LocaleContext";
import AdmitByEmailField from "./AdmitByEmailField";
import OpenLearnersPanel, { type OpenLearner } from "./OpenLearnersPanel";
import PendingInvitesList from "./PendingInvitesList";

type Tab = "open" | "email" | "invites";

/**
 * Nút "Thêm học sinh" + dialog gom ba cách thêm người vào một lớp MANAGED ACTIVE:
 * từ nhóm học tự do, mời bằng email, và danh sách lời mời đang chờ. Chỉ mount phần
 * của tab đang mở ⇒ lời mời chỉ được tải khi giáo viên mở tab đó.
 *
 * Mọi gate (hết chỗ, FEATURE_LOCKED → nâng cấp theo tier của owner) nằm sẵn trong ba
 * panel con — dialog không thêm gate nào.
 */
export default function AddStudentsDialog({
  classId,
  learners,
  seatsRemaining,
}: {
  classId: string;
  learners: OpenLearner[];
  seatsRemaining: number;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("open");

  return (
    <>
      <ModernButton onClick={() => setOpen(true)}>{t("teach.class.addStudents")}</ModernButton>
      <ModernDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("teach.class.addStudentsTitle")}
        maxWidth="sm"
        footer={
          <ModernButton buttonVariant="ghost" onClick={() => setOpen(false)}>
            {t("common.close")}
          </ModernButton>
        }
      >
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {t("teach.class.seatsRemaining", { count: seatsRemaining })}
          </Typography>
          <ModernTabs<Tab>
            ariaLabel={t("teach.class.addStudentsTabs")}
            value={tab}
            onChange={setTab}
            fullWidth
            items={[
              { value: "open", label: t("teach.class.tabOpen") },
              { value: "email", label: t("teach.class.tabEmail") },
              { value: "invites", label: t("teach.class.tabInvites") },
            ]}
          />
          {tab === "open" ? (
            <OpenLearnersPanel
              embedded
              classId={classId}
              learners={learners}
              seatsRemaining={seatsRemaining}
            />
          ) : null}
          {tab === "email" ? <AdmitByEmailField embedded classId={classId} /> : null}
          {tab === "invites" ? <PendingInvitesList embedded classId={classId} /> : null}
        </Stack>
      </ModernDialog>
    </>
  );
}
