"use client";

import {
  Avatar,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { format } from "date-fns";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernEmptyState from "@/components/ModernEmptyState";
import { ArrowIcon, ChatIcon, ImageIcon, SendIcon, TrashIcon, XIcon } from "@/components/icons";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import { safeRandomUUID } from "@/utils/safe-uuid";

interface Message {
  id: string;
  body: string;
  imageUrl: string | null;
  parentId: string | null;
  createdAt: string;
  userId: string | null;
  author: { name: string; image: string | null; role: string | null } | null;
}

/**
 * Comment/reply input. Holds its own text state so typing never re-renders the
 * parent thread — that re-render is what previously stole input focus (the
 * field was remounted on every keystroke) and made typing laggy. Clears itself
 * only when the submit succeeds (onSubmit resolves true).
 */
const Composer = memo(function Composer({
  placeholder,
  busy,
  onSubmit,
  minRows,
  size,
}: {
  placeholder: string;
  busy: boolean;
  onSubmit: (text: string, imageUrl: string | null) => Promise<boolean>;
  minRows?: number;
  size?: "small" | "medium";
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [value, setValue] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  // LOCAL to this composer on purpose (D-347/D5): the thread's `busy` is shared by
  // the root composer, every open reply composer and the delete confirm, so keying
  // the spinner off it would spin Send buttons nobody clicked.
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/discussion/upload-image", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok || !json.success)
        throw new Error(json.error ?? t("courses.discussion.imageUploadError"));
      setImageUrl(json.data.url);
    } catch (err) {
      snackbar.error(serverErrorMessage(t, err, t("courses.discussion.imageUploadError")));
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    /* v8 ignore next -- Send is disabled whenever both text and image are
       empty (see the ModernButton disabled prop below), so this guard can
       never actually short-circuit via the UI; kept as defensive belt/braces. */
    if (!value.trim() && !imageUrl) return;
    setSubmitting(true);
    try {
      const ok = await onSubmit(value, imageUrl);
      if (ok) {
        setValue("");
        setImageUrl(null);
      }
    } finally {
      // A reply composer is unmounted by its own success (the parent clears
      // replyTo), so this may land after unmount — a no-op in React 19.
      setSubmitting(false);
    }
  };

  return (
    <Stack spacing={1} sx={{ width: "100%" }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", width: "100%" }}>
        <ModernTextField
          fullWidth
          size={size}
          // `placeholder` là prop BẮT BUỘC kiểu string (dòng 50), nên dùng nó làm
          // tên là an toàn — không có ca undefined.
          aria-label={placeholder}
          placeholder={placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          kind="textarea"
          minRows={minRows}
        />
        <Tooltip title={t("courses.discussion.attachImage")}>
          <span>
            <IconButton
              onClick={() => fileRef.current?.click()}
              disabled={busy || uploading || !!imageUrl}
              sx={{ mt: 0.5 }}
            >
              {uploading ? <CircularProgress size={20} /> : <ImageIcon size={20} />}
            </IconButton>
          </span>
        </Tooltip>
        <ModernButton
          startIcon={<SendIcon size={18} />}
          disabled={busy || uploading || (!value.trim() && !imageUrl)}
          loading={submitting}
          onClick={submit}
          sx={{ mt: 0.5, flexShrink: 0 }}
        >
          {t("courses.discussion.send")}
        </ModernButton>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          hidden
          onChange={pickImage}
        />
      </Stack>
      {imageUrl ? (
        <Box sx={{ position: "relative", width: "fit-content" }}>
          <Box
            component="img"
            src={imageUrl}
            alt=""
            sx={{ maxHeight: 120, maxWidth: 220, borderRadius: 1, display: "block" }}
          />
          <IconButton
            size="small"
            onClick={() => setImageUrl(null)}
            sx={{
              position: "absolute",
              top: 2,
              right: 2,
              bgcolor: "background.paper",
              "&:hover": { bgcolor: "background.paper" },
            }}
          >
            <XIcon size={16} />
          </IconButton>
        </Box>
      ) : null}
    </Stack>
  );
});

/**
 * A single comment (or reply). Top-level + memoized so it isn't re-created on
 * every parent render — defining it inline previously remounted the whole
 * subtree (and any open reply box) on each keystroke.
 */
const MessageItem = memo(function MessageItem({
  m,
  isReply,
  isAuthenticated,
  canDelete,
  replyOpen,
  busy,
  onToggleReply,
  onDelete,
  onReplySubmit,
  onOpenImage,
}: {
  m: Message;
  isReply?: boolean;
  isAuthenticated: boolean;
  canDelete: boolean;
  replyOpen: boolean;
  busy: boolean;
  onToggleReply: (id: string) => void;
  onDelete: (id: string) => void;
  onReplySubmit: (parentId: string, text: string, imageUrl: string | null) => Promise<boolean>;
  onOpenImage: (url: string) => void;
}) {
  const { t } = useTranslation();
  const roleDisplay =
    m.author?.role?.toUpperCase() === "TEACHER"
      ? t("courses.discussion.roleTeacher")
      : m.author?.role?.toUpperCase() === "STUDENT"
        ? t("courses.discussion.roleStudent")
        : null;
  const authorName = m.author?.name || roleDisplay || t("courses.discussion.anonymous");

  return (
    <Stack direction="row" spacing={1.5} sx={{ ...(isReply ? { ml: 5, mt: 1.5 } : {}) }}>
      <Avatar
        src={m.author?.image ?? undefined}
        sx={{
          width: 40,
          height: 40,
          bgcolor: "primary.main",
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: "var(--lh-text-lg)",
        }}
      >
        {(authorName ?? "?").charAt(0).toUpperCase()}
      </Avatar>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {authorName}
          </Typography>
          {m.author?.name && (m.author?.role === "teacher" || m.author?.role === "admin") ? (
            <ModernChip
              tone="brand"
              label={
                m.author.role === "admin"
                  ? t("courses.discussion.roleAdmin")
                  : t("courses.discussion.roleTeacher")
              }
            />
          ) : null}
          <Typography variant="caption" color="text.secondary">
            {format(new Date(m.createdAt), "HH:mm dd/MM/yyyy")}
          </Typography>
        </Stack>
        {m.body ? (
          <Box
            sx={{
              mt: 0.75,
              px: 1.5,
              py: 1,
              bgcolor: "background.default",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "14px",
            }}
          >
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
              {m.body}
            </Typography>
          </Box>
        ) : null}
        {m.imageUrl ? (
          <Box
            component="img"
            src={m.imageUrl}
            alt=""
            onClick={() => m.imageUrl && onOpenImage(m.imageUrl)}
            sx={{
              mt: 0.75,
              maxHeight: 220,
              maxWidth: "100%",
              borderRadius: 1.5,
              border: "1px solid",
              borderColor: "divider",
              cursor: "zoom-in",
              display: "block",
            }}
          />
        ) : null}
        <Stack direction="row" sx={{ gap: 0.5, mt: 0.25 }}>
          {!isReply && isAuthenticated ? (
            <ModernButton
              buttonVariant="ghost"
              size="small"
              startIcon={<ArrowIcon size={16} sx={{ transform: "scaleX(-1)" }} />}
              onClick={() => onToggleReply(m.id)}
            >
              {t("courses.discussion.reply")}
            </ModernButton>
          ) : null}
          {canDelete ? (
            <IconButton size="small" color="error" onClick={() => onDelete(m.id)} disabled={busy}>
              <TrashIcon size={18} />
            </IconButton>
          ) : null}
        </Stack>
        {replyOpen ? (
          <Box sx={{ mt: 1 }}>
            <Composer
              size="small"
              placeholder={t("courses.discussion.replyPlaceholder")}
              busy={busy}
              onSubmit={(text, img) => onReplySubmit(m.id, text, img)}
            />
          </Box>
        ) : null}
      </Box>
    </Stack>
  );
});

export default function DiscussionThread({
  lessonId,
  currentUserId,
  canModerate,
  isAuthenticated,
  preview,
  isGuest = false,
  shareToken,
}: {
  lessonId: string;
  currentUserId: string | null;
  canModerate: boolean;
  isAuthenticated: boolean;
  preview: boolean;
  isGuest?: boolean;
  shareToken?: string | null;
}) {
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = isGuest && shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
      const res = await fetch(`/api/lessons/${lessonId}/discussion${qs}`);
      const json = await res.json();
      if (!res.ok || !json.success)
        throw new Error(json.error ?? t("courses.discussion.loadError"));
      setMessages(json.data);
    } catch (e) {
      setError(serverErrorMessage(t, e, t("courses.discussion.loadErrorShort")));
    } finally {
      setLoading(false);
    }
  }, [lessonId, isGuest, shareToken, t]);

  useEffect(() => {
    load();
  }, [load]);

  // Returns true on success so the Composer can clear itself.
  const post = useCallback(
    async (text: string, parentId: string | null, imageUrl: string | null): Promise<boolean> => {
      /* v8 ignore next -- every caller (Composer's submit) already blocks
         empty-text-and-no-image via its disabled Send button, so this can't
         be reached from the UI; kept as defensive belt/braces. */
      if (!text.trim() && !imageUrl) return false;
      // Preview: append the message to local state only — never persisted.
      if (preview) {
        const local: Message = {
          id: `preview-${safeRandomUUID()}`,
          body: text,
          imageUrl,
          parentId,
          createdAt: new Date().toISOString(),
          userId: currentUserId,
          author: null,
        };
        setMessages((prev) => [...prev, local]);
        setReplyTo(null);
        snackbar.success(t("courses.discussion.posted"));
        return true;
      }
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(`/api/lessons/${lessonId}/discussion`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            body: text,
            imageUrl: imageUrl ?? undefined,
            parentId: parentId ?? undefined,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.error ?? t("courses.discussion.postError"));
        setReplyTo(null);
        await load();
        snackbar.success(t("courses.discussion.posted"));
        return true;
      } catch (e) {
        setError(serverErrorMessage(t, e, t("courses.discussion.postErrorShort")));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [preview, currentUserId, lessonId, load, snackbar, t],
  );

  const doRemove = useCallback(
    async (id: string) => {
      // Preview: drop the message from local state only — never persisted.
      if (preview) {
        setMessages((prev) => prev.filter((m) => m.id !== id && m.parentId !== id));
        snackbar.success(t("courses.discussion.deleted"));
        return;
      }
      setBusy(true);
      try {
        const res = await fetch(`/api/discussion/${id}`, { method: "DELETE" });
        // Was unchecked: a 403/500 still announced "Comment deleted." and the
        // comment simply reappeared on the next load with no explanation.
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false)
          throw new Error(json.error ?? t("courses.discussion.deleteError"));
        await load();
        snackbar.success(t("courses.discussion.deleted"));
      } catch (e) {
        snackbar.error(serverErrorMessage(t, e, t("courses.discussion.deleteError")));
      } finally {
        setBusy(false);
      }
    },
    [preview, load, snackbar, t],
  );

  const handleToggleReply = useCallback(
    (id: string) => setReplyTo((cur) => (cur === id ? null : id)),
    [],
  );
  const handleDelete = useCallback((id: string) => setPendingDelete(id), []);
  const handleReplySubmit = useCallback(
    (parentId: string, text: string, imageUrl: string | null) => post(text, parentId, imageUrl),
    [post],
  );
  const handlePost = useCallback(
    (text: string, imageUrl: string | null) => post(text, null, imageUrl),
    [post],
  );
  const handleOpenImage = useCallback((url: string) => setLightbox(url), []);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  const topLevel = messages.filter((m) => !m.parentId);
  const repliesOf = (id: string) => messages.filter((m) => m.parentId === id);
  const canDelete = (m: Message) => isAuthenticated && (m.userId === currentUserId || canModerate);

  return (
    <Stack spacing={2}>
      {/* Blocking spinner while posting or deleting a comment. */}
      <LoadingOverlay open={busy} />
      <Typography variant="h5">{t("courses.discussion.title")}</Typography>
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}

      {isAuthenticated ? (
        <Composer
          placeholder={t("courses.discussion.composePlaceholder")}
          busy={busy}
          onSubmit={handlePost}
          minRows={2}
        />
      ) : (
        <ModernAlert severity="info">{t("courses.discussion.signInToJoin")}</ModernAlert>
      )}

      {topLevel.length === 0 ? (
        <ModernEmptyState
          icon={<ChatIcon size={32} />}
          description={t("courses.discussion.empty")}
        />
      ) : (
        <Stack spacing={2.5}>
          {topLevel.map((m) => (
            <Box key={m.id}>
              <MessageItem
                m={m}
                isAuthenticated={isAuthenticated}
                canDelete={canDelete(m)}
                replyOpen={replyTo === m.id}
                busy={busy}
                onToggleReply={handleToggleReply}
                onDelete={handleDelete}
                onReplySubmit={handleReplySubmit}
                onOpenImage={handleOpenImage}
              />
              {repliesOf(m.id).map((r) => (
                <MessageItem
                  key={r.id}
                  m={r}
                  isReply
                  isAuthenticated={isAuthenticated}
                  canDelete={canDelete(r)}
                  replyOpen={false}
                  busy={busy}
                  onToggleReply={handleToggleReply}
                  onDelete={handleDelete}
                  onReplySubmit={handleReplySubmit}
                  onOpenImage={handleOpenImage}
                />
              ))}
            </Box>
          ))}
        </Stack>
      )}

      <ModernDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        maxWidth="xs"
        title={t("courses.discussion.deleteTitle")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setPendingDelete(null)}>
              {t("common.cancel")}
            </ModernButton>
            {/* Stays open until the request settles (D-347/D5): closing eagerly
                unmounted the button before its spinner could ever render. */}
            <Button
              variant="contained"
              color="error"
              loading={busy}
              onClick={async () => {
                // The confirm dialog only opens when pendingDelete is set, so
                // this button is never rendered/clickable with it null.
                /* v8 ignore next */
                if (pendingDelete) await doRemove(pendingDelete);
                setPendingDelete(null);
              }}
            >
              {t("common.delete")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">{t("courses.discussion.deleteConfirm")}</Typography>
      </ModernDialog>

      <ModernDialog
        open={lightbox !== null}
        onClose={() => setLightbox(null)}
        maxWidth="md"
        title={t("courses.discussion.imageTitle")}
      >
        {lightbox ? (
          <Box
            component="img"
            src={lightbox}
            alt=""
            sx={{ width: "100%", height: "auto", borderRadius: 1, display: "block" }}
          />
        ) : null}
      </ModernDialog>
    </Stack>
  );
}
