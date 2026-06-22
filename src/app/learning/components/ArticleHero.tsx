"use client";

import AccessTimeIcon from "@mui/icons-material/AccessTime";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import PersonOutlineIcon from "@mui/icons-material/PersonOutlined";
import EditIcon from "@mui/icons-material/Edit";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Box, Chip, CircularProgress, Stack, Typography, Button } from "@mui/material";
import { format } from "date-fns";
import { enUS, vi as viLocale } from "date-fns/locale";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ActionButton from "@/components/Buttons/ActionButton";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useLocale } from "@/contexts/LocaleContext";
import { resolveLocale } from "@/utils/resolve-locale";
import type { LearningPost } from "@/utils/get-learning-post";
import LanguageSwitcher from "./LanguageSwitcher";

interface ArticleHeroProps {
  post: LearningPost;
}

export default function ArticleHero({ post }: ArticleHeroProps) {
  const { locale } = useLocale();
  const router = useRouter();
  const isVi = locale === "vi";

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const title = resolveLocale(post.title, locale);
  const excerpt = resolveLocale(post.excerpt, locale);

  const handleDelete = async () => {
    setDeleting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/learning/${post.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || (isVi ? "Xóa thất bại" : "Delete failed"));
      }
      // Record + bucket file removed — return to the list (it refetches fresh).
      router.push("/learning");
    } catch (err) {
      setErrorMsg((err as Error).message || (isVi ? "Đã xảy ra lỗi khi xóa" : "An error occurred"));
      setDeleting(false);
    }
  };

  const dateLocale = locale === "vi" ? viLocale : enUS;
  const formattedDate = post.date
    ? format(new Date(post.date), "dd MMMM yyyy", { locale: dateLocale })
    : "";

  return (
    <>
    <Box
      component="header"
      sx={{
        position: "relative",
        width: "100%",
        minHeight: { xs: 320, md: 440 },
        borderRadius: { xs: 0, md: 3 },
        overflow: "hidden",
        mb: { xs: 0, md: 4 },
        mt: { xs: 0, md: 2 },
      }}
    >
      {/* ── Cover image ── */}
      {/* Plain <img> (like LearningImage/cards) so any URL works without
          configuring next/image remote hosts. */}
      {post.coverImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.coverImage}
          alt={title}
          fetchPriority="high"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      ) : (
        /* Gradient fallback when no cover image */
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(135deg, #0B1529 0%, #1E3A5F 40%, #4F46E5 100%)",
          }}
        />
      )}

      {/* ── Dark gradient overlay ── */}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(to top, rgba(11,21,41,0.92) 0%, rgba(11,21,41,0.55) 55%, rgba(11,21,41,0.15) 100%)",
        }}
      />

      {/* ── Content ── */}
      <Box
        sx={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          p: { xs: 3, md: 5 },
        }}
      >
        {/* Tags */}
        {post.tags && post.tags.length > 0 && (
          <Stack direction="row" spacing={1} useFlexGap sx={{ mb: 2, flexWrap: "wrap" }}>
            {post.tags.slice(0, 4).map((tag) => (
              <Chip
                key={tag}
                label={tag}
                size="small"
                sx={{
                  height: 22,
                  fontSize: "0.65rem",
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  background: "rgba(79,70,229,0.75)",
                  color: "#fff",
                  backdropFilter: "blur(4px)",
                  border: "1px solid rgba(255,255,255,0.2)",
                }}
              />
            ))}
          </Stack>
        )}

        {/* Title */}
        <Typography
          variant="h1"
          sx={{
            color: "#fff",
            fontSize: { xs: "1.75rem", md: "2.5rem", lg: "3rem" },
            textShadow: "0 2px 16px rgba(0,0,0,0.4)",
            mb: 1.5,
            maxWidth: 800,
          }}
        >
          {title}
        </Typography>

        {/* Excerpt */}
        {excerpt && (
          <Typography
            variant="body1"
            sx={{
              color: "rgba(255,255,255,0.8)",
              maxWidth: 640,
              mb: 2.5,
              lineHeight: 1.6,
              display: { xs: "none", md: "block" },
            }}
          >
            {excerpt}
          </Typography>
        )}

        {/* ── Meta bar ── */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: { xs: 1.5, md: 2.5 },
          }}
        >
          {/* Author */}
          {post.author && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <PersonOutlineIcon sx={{ fontSize: 16, color: "rgba(255,255,255,0.7)" }} />
              <Typography
                variant="caption"
                sx={{ color: "rgba(255,255,255,0.85)", fontWeight: 500 }}
              >
                {post.author}
              </Typography>
            </Box>
          )}

          {/* Date */}
          {formattedDate && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <CalendarTodayIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.7)" }} />
              <Typography
                variant="caption"
                sx={{ color: "rgba(255,255,255,0.85)", fontWeight: 500 }}
              >
                {formattedDate}
              </Typography>
            </Box>
          )}

          {/* Read time */}
          {post.readTime && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <AccessTimeIcon sx={{ fontSize: 14, color: "rgba(255,255,255,0.7)" }} />
              <Typography
                variant="caption"
                sx={{ color: "rgba(255,255,255,0.85)", fontWeight: 500 }}
              >
                {post.readTime} min read
              </Typography>
            </Box>
          )}

          {/* Action buttons + Language switcher */}
          <Stack
            direction="row"
            spacing={2}
            sx={{ ml: "auto", alignItems: "center" }}
          >
            <Button
              component={Link}
              href={`/learning/editor?id=${post.id}`}
              variant="outlined"
              size="small"
              startIcon={<EditIcon sx={{ fontSize: "1rem !important" }} />}
              sx={{
                height: 32,
                borderRadius: 2,
                borderColor: "rgba(255, 255, 255, 0.4)",
                color: "#fff",
                fontSize: "0.75rem",
                fontWeight: 600,
                textTransform: "none",
                background: "rgba(255, 255, 255, 0.08)",
                backdropFilter: "blur(4px)",
                "&:hover": {
                  borderColor: "#fff",
                  background: "rgba(255, 255, 255, 0.16)",
                },
              }}
            >
              {isVi ? "Chỉnh sửa" : "Edit"}
            </Button>

            <Button
              onClick={() => setConfirmOpen(true)}
              variant="outlined"
              size="small"
              startIcon={<DeleteOutlineIcon sx={{ fontSize: "1rem !important" }} />}
              sx={{
                height: 32,
                borderRadius: 2,
                borderColor: "rgba(239, 68, 68, 0.5)",
                color: "#fff",
                fontSize: "0.75rem",
                fontWeight: 600,
                textTransform: "none",
                background: "rgba(239, 68, 68, 0.16)",
                backdropFilter: "blur(4px)",
                "&:hover": {
                  borderColor: "#EF4444",
                  background: "rgba(239, 68, 68, 0.28)",
                },
              }}
            >
              {isVi ? "Xóa" : "Delete"}
            </Button>
            <LanguageSwitcher />
          </Stack>
        </Box>
      </Box>
    </Box>

      <ModernDialog
        open={confirmOpen}
        onClose={() => {
          if (!deleting) setConfirmOpen(false);
        }}
        title={isVi ? `Xóa "${title}"` : `Delete "${title}"`}
        icon={<WarningAmberIcon sx={{ color: "#EF4444", fontSize: 22 }} />}
        footer={
          <>
            <ActionButton
              buttonVariant="secondary"
              onClick={() => setConfirmOpen(false)}
              disabled={deleting}
            >
              {isVi ? "Hủy" : "Cancel"}
            </ActionButton>
            <ActionButton
              buttonVariant="danger"
              onClick={handleDelete}
              disabled={deleting}
              startIcon={
                deleting ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <DeleteOutlineIcon sx={{ fontSize: 18 }} />
                )
              }
            >
              {deleting ? (isVi ? "Đang xóa..." : "Deleting...") : isVi ? "Xóa" : "Delete"}
            </ActionButton>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
          {isVi
            ? "Hành động này sẽ xóa vĩnh viễn bài viết khỏi cơ sở dữ liệu và tập tin MDX trên bucket. Thao tác không thể khôi phục."
            : "This permanently deletes the article from the database and its MDX file on the bucket. This action cannot be undone."}
        </Typography>
        {errorMsg && (
          <ModernAlert severity="error" sx={{ mt: 2 }}>
            {errorMsg}
          </ModernAlert>
        )}
      </ModernDialog>
    </>
  );
}
