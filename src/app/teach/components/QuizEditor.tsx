"use client";

import { Add, DeleteOutlined } from "@mui/icons-material";
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { QUESTION_TYPES } from "@/lib/validation";

type Option = { text: string; isCorrect: boolean };
type Question = {
  prompt: string;
  type: string;
  points: number;
  explanation: string;
  options: Option[];
};

const emptyQuestion = (): Question => ({
  prompt: "",
  type: "SINGLE_CHOICE",
  points: 1,
  explanation: "",
  options: [
    { text: "", isCorrect: true },
    { text: "", isCorrect: false },
  ],
});

export default function QuizEditor({ lessonId }: { lessonId: string }) {
  const snackbar = useSnackbar();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passingScore, setPassingScore] = useState(70);
  const [questions, setQuestions] = useState<Question[]>([emptyQuestion()]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${lessonId}/quiz`);
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.error ?? "Không tải được bài trắc nghiệm.");
        if (active && json.data) {
          setPassingScore(json.data.passingScore ?? 70);
          setQuestions(
            json.data.questions.map(
              (q: {
                prompt: string;
                type: string;
                points: number;
                explanation: string | null;
                options: Option[];
              }) => ({
                prompt: q.prompt,
                type: q.type,
                points: q.points,
                explanation: q.explanation ?? "",
                options: q.options.map((o) => ({ text: o.text, isCorrect: Boolean(o.isCorrect) })),
              }),
            ),
          );
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Lỗi tải.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [lessonId]);

  const update = (qi: number, patch: Partial<Question>) =>
    setQuestions((qs) => qs.map((q, i) => (i === qi ? { ...q, ...patch } : q)));

  const setOption = (qi: number, oi: number, patch: Partial<Option>) =>
    setQuestions((qs) =>
      qs.map((q, i) => {
        if (i !== qi) return q;
        const single = q.type !== "MULTIPLE_CHOICE";
        const options = q.options.map((o, j) => {
          if (j === oi) return { ...o, ...patch };
          // single-answer types: turning one correct unsets the others
          if (single && patch.isCorrect) return { ...o, isCorrect: false };
          return o;
        });
        return { ...q, options };
      }),
    );

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/quiz`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passingScore,
          questions: questions.map((q) => ({
            prompt: q.prompt,
            type: q.type,
            points: q.points,
            explanation: q.explanation || undefined,
            options: q.options,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Lưu thất bại.");
      snackbar.success("Đã lưu bài trắc nghiệm.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi lưu.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Stack spacing={2}>
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}

      <ModernTextField
        label="Điểm đạt (%)"
        type="number"
        value={passingScore}
        onChange={(e) => setPassingScore(Math.max(0, Math.min(100, Number(e.target.value))))}
        sx={{ width: 160 }}
      />

      {questions.map((q, qi) => (
        <Paper key={qi} variant="outlined" sx={{ p: 2, borderRadius: "14px" }}>
          <Stack direction="row" sx={{ alignItems: "center", mb: 1 }}>
            <Typography variant="caption" sx={{ flex: 1, color: "text.secondary" }}>
              Câu {qi + 1}
            </Typography>
            <IconButton
              size="small"
              color="error"
              disabled={questions.length === 1}
              onClick={() => setQuestions((qs) => qs.filter((_, i) => i !== qi))}
            >
              <DeleteOutlined fontSize="small" />
            </IconButton>
          </Stack>
          <Stack spacing={1.5}>
            <ModernTextField
              label="Câu hỏi"
              value={q.prompt}
              onChange={(e) => update(qi, { prompt: e.target.value })}
              fullWidth
              kind="textarea"
              minRows={2}
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <ModernTextField
                select
                label="Loại"
                value={q.type}
                onChange={(e) => update(qi, { type: e.target.value })}
                sx={{ minWidth: 180 }}
              >
                {QUESTION_TYPES.map((t) => (
                  <MenuItem key={t} value={t}>
                    {t}
                  </MenuItem>
                ))}
              </ModernTextField>
              <ModernTextField
                label="Điểm"
                type="number"
                value={q.points}
                onChange={(e) => update(qi, { points: Math.max(1, Number(e.target.value)) })}
                sx={{ width: 120 }}
              />
            </Stack>

            <Divider textAlign="left">
              <Typography variant="caption">Lựa chọn (tích đáp án đúng)</Typography>
            </Divider>
            {q.options.map((o, oi) => (
              <Stack key={oi} direction="row" sx={{ alignItems: "center", gap: 1 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={o.isCorrect}
                      onChange={(e) => setOption(qi, oi, { isCorrect: e.target.checked })}
                    />
                  }
                  label=""
                  sx={{ m: 0 }}
                />
                <ModernTextField
                  value={o.text}
                  onChange={(e) => setOption(qi, oi, { text: e.target.value })}
                  placeholder={`Lựa chọn ${oi + 1}`}
                  fullWidth
                  size="small"
                />
                <IconButton
                  size="small"
                  color="error"
                  disabled={q.options.length <= 2}
                  onClick={() => update(qi, { options: q.options.filter((_, j) => j !== oi) })}
                >
                  <DeleteOutlined fontSize="small" />
                </IconButton>
              </Stack>
            ))}
            <Box>
              <Button
                size="small"
                startIcon={<Add />}
                onClick={() =>
                  update(qi, { options: [...q.options, { text: "", isCorrect: false }] })
                }
              >
                Thêm lựa chọn
              </Button>
            </Box>

            <ModernTextField
              label="Giải thích (hiện sau khi nộp)"
              value={q.explanation}
              onChange={(e) => update(qi, { explanation: e.target.value })}
              fullWidth
              kind="textarea"
              minRows={1}
            />
          </Stack>
        </Paper>
      ))}

      <Stack direction="row" spacing={1.5}>
        <Button startIcon={<Add />} onClick={() => setQuestions((qs) => [...qs, emptyQuestion()])}>
          Thêm câu hỏi
        </Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {saving ? "Đang lưu…" : "Lưu bài trắc nghiệm"}
        </Button>
      </Stack>
    </Stack>
  );
}
