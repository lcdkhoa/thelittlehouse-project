"use client";

import { DeleteOutlined, Reply, Send } from "@mui/icons-material";
import {
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { format } from "date-fns";
import { memo, useCallback, useEffect, useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";

interface Message {
  id: string;
  body: string;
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
  onSubmit: (text: string) => Promise<boolean>;
  minRows?: number;
  size?: "small" | "medium";
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");

  const submit = async () => {
    if (!value.trim()) return;
    const ok = await onSubmit(value);
    if (ok) setValue("");
  };

  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", width: "100%" }}>
      <ModernTextField
        fullWidth
        size={size}
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        kind="textarea"
        minRows={minRows}
      />
      <Button
        variant="contained"
        startIcon={<Send />}
        disabled={busy || !value.trim()}
        onClick={submit}
        sx={{ mt: 0.5 }}
      >
        {t("courses.discussion.send")}
      </Button>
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
}: {
  m: Message;
  isReply?: boolean;
  isAuthenticated: boolean;
  canDelete: boolean;
  replyOpen: boolean;
  busy: boolean;
  onToggleReply: (id: string) => void;
  onDelete: (id: string) => void;
  onReplySubmit: (parentId: string, text: string) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  return (
    <Stack direction="row" spacing={1.5} sx={{ ...(isReply ? { ml: 5, mt: 1.5 } : {}) }}>
      <Avatar
        src={m.author?.image ?? undefined}
        sx={{ width: 36, height: 36, bgcolor: "primary.main", fontSize: 14 }}
      >
        {(m.author?.name ?? "?").charAt(0).toUpperCase()}
      </Avatar>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {m.author?.name ?? t("courses.discussion.anonymous")}
          </Typography>
          {m.author?.role === "teacher" || m.author?.role === "admin" ? (
            <Chip
              size="small"
              label={
                m.author.role === "admin"
                  ? t("courses.discussion.roleAdmin")
                  : t("courses.discussion.roleTeacher")
              }
              color="primary"
              variant="outlined"
              sx={{ height: 18 }}
            />
          ) : null}
          <Typography variant="caption" color="text.secondary">
            {format(new Date(m.createdAt), "HH:mm dd/MM/yyyy")}
          </Typography>
        </Stack>
        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mt: 0.25 }}>
          {m.body}
        </Typography>
        <Stack direction="row" sx={{ gap: 0.5, mt: 0.25 }}>
          {!isReply && isAuthenticated ? (
            <Button
              size="small"
              startIcon={<Reply fontSize="small" />}
              onClick={() => onToggleReply(m.id)}
            >
              {t("courses.discussion.reply")}
            </Button>
          ) : null}
          {canDelete ? (
            <IconButton size="small" color="error" onClick={() => onDelete(m.id)} disabled={busy}>
              <DeleteOutlined fontSize="small" />
            </IconButton>
          ) : null}
        </Stack>
        {replyOpen ? (
          <Box sx={{ mt: 1 }}>
            <Composer
              size="small"
              placeholder={t("courses.discussion.replyPlaceholder")}
              busy={busy}
              onSubmit={(text) => onReplySubmit(m.id, text)}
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
}: {
  lessonId: string;
  currentUserId: string | null;
  canModerate: boolean;
  isAuthenticated: boolean;
  preview: boolean;
}) {
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/lessons/${lessonId}/discussion`);
      const json = await res.json();
      if (!res.ok || !json.success)
        throw new Error(json.error ?? t("courses.discussion.loadError"));
      setMessages(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("courses.discussion.loadErrorShort"));
    } finally {
      setLoading(false);
    }
  }, [lessonId, t]);

  useEffect(() => {
    load();
  }, [load]);

  // Returns true on success so the Composer can clear itself.
  const post = useCallback(
    async (text: string, parentId: string | null): Promise<boolean> => {
      if (!text.trim()) return false;
      // Preview: append the message to local state only — never persisted.
      if (preview) {
        const local: Message = {
          id: `preview-${crypto.randomUUID()}`,
          body: text,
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
          body: JSON.stringify({ body: text, parentId: parentId ?? undefined }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.error ?? t("courses.discussion.postError"));
        setReplyTo(null);
        await load();
        snackbar.success(t("courses.discussion.posted"));
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : t("courses.discussion.postErrorShort"));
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
        await fetch(`/api/discussion/${id}`, { method: "DELETE" });
        await load();
        snackbar.success(t("courses.discussion.deleted"));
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
    (parentId: string, text: string) => post(text, parentId),
    [post],
  );
  const handlePost = useCallback((text: string) => post(text, null), [post]);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  const topLevel = messages.filter((m) => !m.parentId);
  const repliesOf = (id: string) => messages.filter((m) => m.parentId === id);
  const canDelete = (m: Message) =>
    isAuthenticated && (m.userId === currentUserId || canModerate);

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
        <Typography variant="body2" color="text.secondary">
          {t("courses.discussion.empty")}
        </Typography>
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
            <Button onClick={() => setPendingDelete(null)}>{t("common.cancel")}</Button>
            <Button
              variant="contained"
              color="error"
              disabled={busy}
              onClick={() => {
                if (pendingDelete) doRemove(pendingDelete);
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
    </Stack>
  );
}
