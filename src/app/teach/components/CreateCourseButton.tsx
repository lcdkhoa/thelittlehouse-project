"use client";

import { Add } from "@mui/icons-material";
import { Button, Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";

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
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, slug: slug || slugify(title), excerpt }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Tạo khoá học thất bại.");
      router.push(`/teach/courses/${json.data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi xảy ra.");
      setPending(false);
    }
  };

  return (
    <>
      <Button variant="contained" startIcon={<Add />} onClick={() => setOpen(true)}>
        Tạo khoá học
      </Button>
      <ModernDialog
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        maxWidth="sm"
        title="Tạo khoá học mới"
        icon={<Add />}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={pending}>
              Huỷ
            </Button>
            <Button
              variant="contained"
              onClick={create}
              disabled={pending || !title.trim() || !excerpt.trim()}
            >
              {pending ? "Đang tạo…" : "Tạo"}
            </Button>
          </>
        }
      >
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
          <ModernTextField
            label="Tiêu đề"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!slugEdited) setSlug(slugify(e.target.value));
            }}
            fullWidth
            autoFocus
          />
          <ModernTextField
            label="Slug"
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setSlugEdited(true);
            }}
            helperText="Chữ thường, nối bằng dấu gạch ngang."
            fullWidth
          />
          <ModernTextField
            label="Mô tả ngắn"
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            fullWidth
            kind="textarea"
            minRows={2}
          />
        </Stack>
      </ModernDialog>
    </>
  );
}
