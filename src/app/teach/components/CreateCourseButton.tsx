"use client";

import { Add } from "@mui/icons-material";
import { Button, Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { apiFetch } from "@/lib/api-fetch";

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
      setError(e instanceof Error ? e.message : t("teach.common.genericError"));
      setPending(false);
    }
  };

  return (
    <>
      <Button variant="contained" startIcon={<Add />} onClick={() => setOpen(true)}>
        {t("teach.createCourse.button")}
      </Button>
      <ModernDialog
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        maxWidth="sm"
        title={t("teach.createCourse.dialogTitle")}
        icon={<Add />}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={pending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="contained"
              onClick={create}
              disabled={pending || !title.trim() || !excerpt.trim()}
            >
              {pending ? t("teach.createCourse.creating") : t("teach.createCourse.submit")}
            </Button>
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
