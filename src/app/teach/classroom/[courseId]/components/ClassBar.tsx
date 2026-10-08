"use client";

import {
  Box,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  Menu,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { MoreVertIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import type { ClassSummary } from "@/lib/class-roster";
import { apiClient } from "@/utils/api-client";

/** Props may arrive from RSC with Date serialized to ISO strings. */
export type ClassBarClass = Omit<ClassSummary, "startsAt" | "endsAt"> & {
  startsAt: Date | string | null;
  endsAt: Date | string | null;
};

type DialogMode = "create" | "edit" | "end" | "delete" | null;
type EndMode = "review" | "remove";
type Anchor = "CLASS_START" | "ENROLLMENT";

const ERROR_KEYS: Record<string, string> = {
  CLASS_ACTIVE_EXISTS: "teach.class.errorActiveExists",
  CLASS_HAS_HISTORY: "teach.class.errorHasHistory",
  CLASS_OPEN_IMMUTABLE: "teach.class.errorOpenImmutable",
  CLASS_ALREADY_ENDED: "teach.class.errorAlreadyEnded",
  CLASS_NOT_FOUND: "teach.class.errorNotFound",
  CLASS_WRITE_CONFLICT: "teach.class.errorWriteConflict",
};

function toDate(v: Date | string | null | undefined): Date | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Class switcher + lifecycle actions for `/teach/classroom/[courseId]`.
 *
 * Layout cannot read `searchParams` in the App Router, so this client bar reads
 * `?class=` via `useSearchParams` and updates it with `router.replace` (no history spam).
 */
export default function ClassBar({
  courseId,
  classes,
  canManage = true,
}: {
  courseId: string;
  classes: ClassBarClass[];
  canManage?: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const searchParams = useSearchParams();

  const errText = (e: unknown) => {
    const code = e instanceof Error ? e.message : "";
    return t(ERROR_KEYS[code] ?? "teach.class.requestFailed");
  };

  const requestedId = searchParams.get("class");
  const active =
    (requestedId ? classes.find((c) => c.id === requestedId) : null) ?? classes[0] ?? null;

  const hasManagedActive = classes.some((c) => c.kind === "MANAGED" && c.status === "ACTIVE");
  const isManagedActive = active?.kind === "MANAGED" && active.status === "ACTIVE";
  const canDeleteEmpty =
    canManage && active?.kind === "MANAGED" && active.status === "ACTIVE" && active.seatCount === 0;

  const showMenu = canManage && isManagedActive;
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const closeMenu = () => setMenuAnchor(null);

  const [dialog, setDialog] = useState<DialogMode>(null);
  const [pending, setPending] = useState(false);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [startsAt, setStartsAt] = useState<Date | null>(null);
  const [endsAt, setEndsAt] = useState<Date | null>(null);
  const [anchor, setAnchor] = useState<Anchor>("CLASS_START");
  const [endMode, setEndMode] = useState<EndMode>("review");
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setTitle("");
    setNote("");
    setStartsAt(null);
    setEndsAt(null);
    setAnchor("CLASS_START");
    setFormError(null);
    setDialog("create");
  };

  const openEdit = () => {
    if (!active || active.kind !== "MANAGED") return;
    setTitle(active.title ?? "");
    setNote(active.note ?? "");
    setStartsAt(toDate(active.startsAt));
    setEndsAt(toDate(active.endsAt));
    setAnchor(active.anchor);
    setFormError(null);
    setDialog("edit");
  };

  const openEnd = () => {
    setEndMode("review");
    setFormError(null);
    setDialog("end");
  };

  const selectClass = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("class", id);
    router.replace(`?${params.toString()}`);
  };

  const classLabel = (c: ClassBarClass) =>
    c.kind === "OPEN" ? t("teach.class.openClassLabel") : (c.title ?? c.id);

  const refresh = () => router.refresh();

  const submitCreate = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError(t("teach.class.titleRequired"));
      return;
    }
    setPending(true);
    setFormError(null);
    try {
      const created = await apiClient<{ id: string }>(`/api/courses/${courseId}/classes`, "POST", {
        title: trimmed,
        note: note.trim() || null,
        startsAt,
        endsAt,
        anchor,
      });
      snackbar.success(t("teach.class.createSuccess"));
      setDialog(null);
      router.replace(`?class=${created.id}`);
      refresh();
    } catch (e) {
      setFormError(errText(e));
    } finally {
      setPending(false);
    }
  };

  const submitEdit = async () => {
    if (!active) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError(t("teach.class.titleRequired"));
      return;
    }
    setPending(true);
    setFormError(null);
    try {
      await apiClient(`/api/classes/${active.id}`, "PATCH", {
        title: trimmed,
        note: note.trim() || null,
        startsAt,
        endsAt,
        anchor,
      });
      snackbar.success(t("teach.class.updateSuccess"));
      setDialog(null);
      refresh();
    } catch (e) {
      setFormError(errText(e));
    } finally {
      setPending(false);
    }
  };

  const submitEnd = async () => {
    if (!active) return;
    setPending(true);
    setFormError(null);
    try {
      await apiClient(`/api/classes/${active.id}`, "PATCH", {
        status: "ENDED",
        mode: endMode,
      });
      snackbar.success(t("teach.class.endSuccess"));
      setDialog(null);
      refresh();
    } catch (e) {
      setFormError(errText(e));
    } finally {
      setPending(false);
    }
  };

  const submitDelete = async () => {
    if (!active) return;
    setPending(true);
    setFormError(null);
    try {
      await apiClient(`/api/classes/${active.id}`, "DELETE");
      snackbar.success(t("teach.class.deleteSuccess"));
      setDialog(null);
      const params = new URLSearchParams(searchParams.toString());
      params.delete("class");
      const q = params.toString();
      router.replace(q ? `?${q}` : "?");
      refresh();
    } catch (e) {
      setFormError(errText(e));
    } finally {
      setPending(false);
    }
  };

  const formFields = (
    <Stack spacing={2}>
      <ModernTextField
        label={t("teach.class.fieldTitle")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
        fullWidth
        disabled={pending}
      />
      <ModernTextField
        label={t("teach.class.fieldNote")}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        fullWidth
        multiline
        minRows={2}
        disabled={pending}
      />
      <ModernDateTimePicker
        mode="date"
        label={t("teach.class.fieldStartsAt")}
        value={startsAt}
        onChange={(v) => setStartsAt(v instanceof Date || v == null ? v : null)}
        disabled={pending}
      />
      <ModernDateTimePicker
        mode="date"
        label={t("teach.class.fieldEndsAt")}
        value={endsAt}
        onChange={(v) => setEndsAt(v instanceof Date || v == null ? v : null)}
        disabled={pending}
      />
      <FormControl fullWidth size="small" disabled={pending}>
        <InputLabel id="class-anchor-label">{t("teach.class.fieldAnchor")}</InputLabel>
        <Select
          labelId="class-anchor-label"
          label={t("teach.class.fieldAnchor")}
          value={anchor}
          onChange={(e) => setAnchor(e.target.value as Anchor)}
        >
          <MenuItem value="CLASS_START">{t("teach.class.anchorClassStart")}</MenuItem>
          <MenuItem value="ENROLLMENT">{t("teach.class.anchorEnrollment")}</MenuItem>
        </Select>
      </FormControl>
      {formError ? (
        <Typography variant="body2" color="error">
          {formError}
        </Typography>
      ) : null}
    </Stack>
  );

  return (
    <>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1.5,
          mb: 2,
        }}
      >
        <Typography
          component="span"
          variant="body2"
          sx={{ color: "text.secondary", fontWeight: 600 }}
        >
          {t("teach.class.selectLabel")}
        </Typography>
        <FormControl size="small" sx={{ minWidth: 220 }}>
          {/* FormControl bọc ngoài KHÔNG có InputLabel nên combobox vô danh.
              `aria-label` đi thẳng vào Select là được — đo được là với Select
              thì cả aria-label / inputProps / slotProps.input đều tới combobox
              (khác SwitchBase, nơi inputProps bị bỏ qua). */}
          <Select
            aria-label={t("teach.class.pickClass")}
            value={active?.id ?? ""}
            displayEmpty
            onChange={(e) => selectClass(String(e.target.value))}
            renderValue={() => {
              if (!active) return "";
              return (
                <Box component="span">
                  {classLabel(active)}
                  {active.status === "ENDED" ? ` · ${t("teach.class.ended")}` : ""}
                </Box>
              );
            }}
          >
            {classes.map((c) => (
              <MenuItem key={c.id} value={c.id}>
                <Stack spacing={0.25}>
                  <Typography variant="body2">
                    {classLabel(c)}
                    {c.status === "ENDED" ? ` · ${t("teach.class.ended")}` : ""}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t("teach.class.learnerCount", { count: c.seatCount })}
                  </Typography>
                </Stack>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {active ? (
          <ModernChip
            size="small"
            tone="neutral"
            label={t("teach.class.learnerCount", { count: active.seatCount })}
          />
        ) : null}
        {showMenu ? (
          <IconButton
            size="small"
            aria-label={t("teach.class.menu")}
            onClick={(e) => setMenuAnchor(e.currentTarget)}
          >
            <MoreVertIcon size={20} />
          </IconButton>
        ) : null}
        {canManage && !hasManagedActive ? (
          <ModernButton size="small" onClick={openCreate}>
            {t("teach.class.create")}
          </ModernButton>
        ) : null}
      </Box>

      <Menu
        open={!!menuAnchor}
        anchorEl={menuAnchor}
        onClose={closeMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
      >
        <MenuItem
          onClick={() => {
            closeMenu();
            openEdit();
          }}
        >
          {t("teach.class.edit")}
        </MenuItem>
        <MenuItem
          onClick={() => {
            closeMenu();
            openEnd();
          }}
        >
          {t("teach.class.end")}
        </MenuItem>
        {canDeleteEmpty ? (
          <MenuItem
            onClick={() => {
              closeMenu();
              setDialog("delete");
            }}
            sx={{ color: "error.main" }}
          >
            {t("teach.class.delete")}
          </MenuItem>
        ) : null}
      </Menu>

      <ModernDialog
        open={dialog === "create"}
        onClose={pending ? () => {} : () => setDialog(null)}
        title={t("teach.class.createTitle")}
        maxWidth="sm"
        footer={
          <>
            <ModernButton buttonVariant="ghost" disabled={pending} onClick={() => setDialog(null)}>
              {t("common.cancel")}
            </ModernButton>
            {/* Verb + spinner, not spinner alone (owner, 2026-08-07 / D-347/D6):
                keeps the five teach.class.* progress strings in use rather than
                deleting them, and says WHAT is happening, not just that
                something is. */}
            <ModernButton loading={pending} loadingPosition="start" onClick={submitCreate}>
              {pending ? t("teach.class.creating") : t("teach.class.create")}
            </ModernButton>
          </>
        }
      >
        {formFields}
      </ModernDialog>

      <ModernDialog
        open={dialog === "edit"}
        onClose={pending ? () => {} : () => setDialog(null)}
        title={t("teach.class.editTitle")}
        maxWidth="sm"
        footer={
          <>
            <ModernButton buttonVariant="ghost" disabled={pending} onClick={() => setDialog(null)}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton loading={pending} loadingPosition="start" onClick={submitEdit}>
              {pending ? t("teach.class.saving") : t("teach.class.save")}
            </ModernButton>
          </>
        }
      >
        {formFields}
      </ModernDialog>

      <ModernDialog
        open={dialog === "end"}
        onClose={pending ? () => {} : () => setDialog(null)}
        title={t("teach.class.endTitle")}
        maxWidth="sm"
        footer={
          <>
            <ModernButton buttonVariant="ghost" disabled={pending} onClick={() => setDialog(null)}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton loading={pending} loadingPosition="start" onClick={submitEnd}>
              {pending
                ? t("teach.class.ending")
                : active && active.seatCount > 0
                  ? t("teach.class.endConfirm", { count: active.seatCount })
                  : t("teach.class.endConfirmZero")}
            </ModernButton>
          </>
        }
      >
        <RadioGroup value={endMode} onChange={(_, v) => setEndMode(v as EndMode)}>
          <FormControlLabel
            value="review"
            control={<Radio />}
            label={
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {t("teach.class.endReview")}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t("teach.class.endReviewHelp")}
                </Typography>
              </Box>
            }
          />
          <FormControlLabel
            value="remove"
            control={<Radio />}
            label={
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {t("teach.class.endRemove")}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t("teach.class.endRemoveHelp")}
                </Typography>
              </Box>
            }
          />
        </RadioGroup>
        {formError ? (
          <Typography variant="body2" color="error" sx={{ mt: 1 }}>
            {formError}
          </Typography>
        ) : null}
      </ModernDialog>

      <ModernDialog
        open={dialog === "delete"}
        onClose={pending ? () => {} : () => setDialog(null)}
        title={t("teach.class.deleteTitle")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" disabled={pending} onClick={() => setDialog(null)}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton
              loading={pending}
              loadingPosition="start"
              buttonVariant="secondary"
              onClick={submitDelete}
            >
              {pending ? t("teach.class.deleting") : t("teach.class.deleteConfirm")}
            </ModernButton>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {t("teach.class.deleteHelp")}
        </Typography>
        {formError ? (
          <Typography variant="body2" color="error" sx={{ mt: 1 }}>
            {formError}
          </Typography>
        ) : null}
      </ModernDialog>
    </>
  );
}
