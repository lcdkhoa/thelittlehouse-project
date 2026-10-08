"use client";

import { Box, Checkbox, FormControlLabel, Stack, Typography } from "@mui/material";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { FEATURES } from "@/configs/features";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { UsersIcon } from "@/components/icons";

export type OpenLearner = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
};

/**
 * Panel "Học tự do" — nguồn duy nhất hợp lệ cho POST …/members { userIds }.
 * Chỉ hiện khi đang xem lớp MANAGED ACTIVE (`classId` non-null).
 */
export default function OpenLearnersPanel({
  classId,
  learners,
  seatsRemaining,
  embedded = false,
}: {
  classId: string | null;
  learners: OpenLearner[];
  seatsRemaining: number;
  /** Trong dialog: bỏ vỏ ModernPanel (tiêu đề + mô tả số chỗ do dialog đảm nhiệm). */
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const { openUpgrade } = useEntitlements();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState(false);
  const [locked, setLocked] = useState<{ limit?: number; current?: number } | null>(null);

  const allIds = useMemo(() => learners.map((l) => l.id), [learners]);
  const n = selected.size;
  const overSeats = n > seatsRemaining;

  if (classId == null) return null;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((prev) => (prev.size === allIds.length ? new Set() : new Set(allIds)));
  };

  const admit = async () => {
    if (n === 0 || !classId) return;
    setPending(true);
    setLocked(null);
    try {
      const res = await fetch(`/api/classes/${classId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userIds: [...selected] }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json.code === "FEATURE_LOCKED") {
        setLocked({ limit: json.limit, current: json.current });
        return;
      }
      if (!res.ok || json.success === false) {
        snackbar.error(t("teach.class.requestFailed"));
        return;
      }
      const count = json.data?.admitted?.length ?? n;
      snackbar.success(t("teach.class.admitted", { count }));
      setSelected(new Set());
      router.refresh();
    } catch {
      snackbar.error(t("teach.class.requestFailed"));
    } finally {
      setPending(false);
    }
  };

  if (learners.length === 0) {
    const empty = (
      <ModernEmptyState
        icon={<UsersIcon size={32} />}
        description={t("teach.class.openLearnersEmpty")}
      />
    );
    return embedded ? (
      empty
    ) : (
      <ModernPanel title={t("teach.class.openLearnersTitle", { count: 0 })} sx={{ mb: 3 }}>
        {empty}
      </ModernPanel>
    );
  }

  const admitButton = (
    <ModernButton size="small" disabled={n === 0} loading={pending} onClick={admit}>
      {t("teach.class.admitSelected", { count: n })}
    </ModernButton>
  );

  const body = (
    <Stack spacing={1.5}>
      {embedded ? (
        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>{admitButton}</Box>
      ) : null}
      {overSeats ? (
        <ModernAlert severity="warning">{t("teach.class.notEnoughSeats")}</ModernAlert>
      ) : null}
      {locked ? (
        <Stack spacing={1}>
          <ModernAlert severity="warning">
            {t("teach.class.seatsLocked", {
              limit: locked.limit ?? "—",
              current: locked.current ?? "—",
            })}
          </ModernAlert>
          <ModernButton size="small" onClick={() => openUpgrade(FEATURES.MAX_ACTIVE_STUDENTS)}>
            {t("teach.class.upgradeSeats")}
          </ModernButton>
        </Stack>
      ) : null}

      <FormControlLabel
        control={
          <Checkbox
            checked={selected.size === allIds.length && allIds.length > 0}
            indeterminate={selected.size > 0 && selected.size < allIds.length}
            onChange={toggleAll}
          />
        }
        label={t("teach.class.selectAll")}
      />

      <Stack spacing={0.5}>
        {learners.map((l) => (
          <Box
            key={l.id}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              py: 0.5,
              borderBottom: "1px solid",
              borderColor: "divider",
            }}
          >
            {/* Thẻ bọc là <Box> trần (không `component="label"`) nên ô tích
                  KHÔNG lấy được tên từ nội dung hàng — khác ChoiceOptionCard.
                  `slotProps.input`, không `inputProps`: MUI 9 bỏ qua inputProps
                  trên SwitchBase (đo được: ra null). */}
            <Checkbox
              slotProps={{
                input: {
                  "aria-label": t("teach.class.selectLearner", {
                    name: l.name?.trim() || l.email,
                  }),
                },
              }}
              checked={selected.has(l.id)}
              onChange={() => toggle(l.id)}
            />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {l.name?.trim() || l.email}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap>
                {l.email}
              </Typography>
            </Box>
          </Box>
        ))}
      </Stack>
    </Stack>
  );

  return embedded ? (
    body
  ) : (
    <ModernPanel
      title={t("teach.class.openLearnersTitle", { count: learners.length })}
      description={t("teach.class.seatsRemaining", { count: seatsRemaining })}
      sx={{ mb: 3 }}
      action={admitButton}
    >
      {body}
    </ModernPanel>
  );
}
