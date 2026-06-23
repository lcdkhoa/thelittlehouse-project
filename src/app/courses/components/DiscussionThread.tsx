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
import { useCallback, useEffect, useState } from "react";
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
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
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

  const post = async (text: string, parentId: string | null) => {
    if (!text.trim()) return;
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
      setBody("");
      setReplyBody("");
      setReplyTo(null);
      snackbar.success(t("courses.discussion.posted"));
      return;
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
      if (!res.ok || !json.success) throw new Error(json.error ?? t("courses.discussion.postError"));
      setBody("");
      setReplyBody("");
      setReplyTo(null);
      await load();
      snackbar.success(t("courses.discussion.posted"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("courses.discussion.postErrorShort"));
    } finally {
      setBusy(false);
    }
  };

  const doRemove = async (id: string) => {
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
  };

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

  const MessageItem = ({ m, isReply }: { m: Message; isReply?: boolean }) => (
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
              onClick={() => setReplyTo(replyTo === m.id ? null : m.id)}
            >
              {t("courses.discussion.reply")}
            </Button>
          ) : null}
          {canDelete(m) ? (
            <IconButton
              size="small"
              color="error"
              onClick={() => setPendingDelete(m.id)}
              disabled={busy}
            >
              <DeleteOutlined fontSize="small" />
            </IconButton>
          ) : null}
        </Stack>
        {replyTo === m.id ? (
          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
            <ModernTextField
              size="small"
              fullWidth
              placeholder={t("courses.discussion.replyPlaceholder")}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              kind="textarea"
            />
            <Button
              variant="contained"
              disabled={busy || !replyBody.trim()}
              onClick={() => post(replyBody, m.id)}
            >
              {t("courses.discussion.send")}
            </Button>
          </Stack>
        ) : null}
      </Box>
    </Stack>
  );

  return (
    <Stack spacing={2}>
      <Typography variant="h5">{t("courses.discussion.title")}</Typography>
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}

      {isAuthenticated ? (
        <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
          <ModernTextField
            fullWidth
            placeholder={t("courses.discussion.composePlaceholder")}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            kind="textarea"
            minRows={2}
          />
          <Button
            variant="contained"
            startIcon={<Send />}
            disabled={busy || !body.trim()}
            onClick={() => post(body, null)}
            sx={{ mt: 0.5 }}
          >
            {t("courses.discussion.send")}
          </Button>
        </Stack>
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
              <MessageItem m={m} />
              {repliesOf(m.id).map((r) => (
                <MessageItem key={r.id} m={r} isReply />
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
