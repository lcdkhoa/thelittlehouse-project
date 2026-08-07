"use client";

import { Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import { PlusIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { apiFetch } from "@/lib/api-fetch";
import { serverErrorMessage } from "@/lib/resolve-field-error";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/gi, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export default function CreateCourseButton() {
  const router = useRouter();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setPending(true);
    setError(null);
    try {
      const res = await apiFetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, slug: slug || slugify(title), excerpt }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.createCourse.error"));
      router.push(`/teach/courses/${json.data.id}`);
    } catch (e) {
      setError(serverErrorMessage(t, e, t("teach.common.genericError")));
      setPending(false);
    }
  };

  return (
    <>
      <ModernButton
        buttonVariant="primary"
        startIcon={<PlusIcon size={18} />}
        onClick={() => setOpen(true)}
      >
        {t("teach.createCourse.button")}
      </ModernButton>
      <ModernDialog
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        maxWidth="sm"
        title={t("teach.createCourse.dialogTitle")}
        icon={<PlusIcon size={20} />}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton
              buttonVariant="primary"
              onClick={create}
              disabled={!title.trim() || !excerpt.trim()}
              loading={pending}
              loadingPosition="start"
            >
              {pending ? t("teach.createCourse.creating") : t("teach.createCourse.submit")}
            </ModernButton>
          </>
        }
      >
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
          <ModernTextField
            label={t("teach.fields.title")}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!slugEdited) setSlug(slugify(e.target.value));
            }}
            required
            fullWidth
            autoFocus
          />
          <ModernTextField
            label={t("teach.fields.slug")}
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setSlugEdited(true);
            }}
            helperText={t("teach.createCourse.slugHelper")}
            required
            fullWidth
          />
          <ModernTextField
            label={t("teach.fields.excerpt")}
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            required
            fullWidth
            kind="textarea"
            minRows={2}
          />
        </Stack>
      </ModernDialog>
    </>
  );
}
