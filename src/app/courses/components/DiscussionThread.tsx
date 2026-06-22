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
}: {
  lessonId: string;
  currentUserId: string | null;
  canModerate: boolean;
  isAuthenticated: boolean;
}) {
  const snackbar = useSnackbar();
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
      if (!res.ok || !json.success) throw new Error(json.error ?? "Không tải được thảo luận.");
      setMessages(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải.");
    } finally {
      setLoading(false);
    }
  }, [lessonId]);

  useEffect(() => {
    load();
  }, [load]);

  const post = async (text: string, parentId: string | null) => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/discussion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text, parentId: parentId ?? undefined }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Gửi thất bại.");
      setBody("");
      setReplyBody("");
      setReplyTo(null);
      await load();
      snackbar.success("Đã đăng bình luận.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi gửi.");
    } finally {
      setBusy(false);
    }
  };

  const doRemove = async (id: string) => {
    setBusy(true);
    try {
      await fetch(`/api/discussion/${id}`, { method: "DELETE" });
      await load();
      snackbar.success("Đã xoá bình luận.");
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
            {m.author?.name ?? "Người dùng"}
          </Typography>
          {m.author?.role === "teacher" || m.author?.role === "admin" ? (
            <Chip
              size="small"
              label={m.author.role === "admin" ? "Quản trị" : "Giáo viên"}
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
              Trả lời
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
              placeholder="Viết trả lời…"
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              kind="textarea"
            />
            <Button
              variant="contained"
              disabled={busy || !replyBody.trim()}
              onClick={() => post(replyBody, m.id)}
            >
              Gửi
            </Button>
          </Stack>
        ) : null}
      </Box>
    </Stack>
  );

  return (
    <Stack spacing={2}>
      <Typography variant="h5">Thảo luận</Typography>
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}

      {isAuthenticated ? (
        <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
          <ModernTextField
            fullWidth
            placeholder="Chia sẻ suy nghĩ của bạn…"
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
            Gửi
          </Button>
        </Stack>
      ) : (
        <ModernAlert severity="info">Đăng nhập để tham gia thảo luận.</ModernAlert>
      )}

      {topLevel.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Chưa có thảo luận nào. Hãy là người đầu tiên!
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
        title="Xác nhận xoá"
        footer={
          <>
            <Button onClick={() => setPendingDelete(null)}>Huỷ</Button>
            <Button
              variant="contained"
              color="error"
              disabled={busy}
              onClick={() => {
                if (pendingDelete) doRemove(pendingDelete);
                setPendingDelete(null);
              }}
            >
              Xoá
            </Button>
          </>
        }
      >
        <Typography variant="body2">Xoá bình luận này?</Typography>
      </ModernDialog>
    </Stack>
  );
}
