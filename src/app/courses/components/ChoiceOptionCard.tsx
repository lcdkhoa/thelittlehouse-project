"use client";

import { Box, Checkbox, Radio, Typography } from "@mui/material";
import MathText from "@/components/BlockEditor/render/MathText";
import QuizFieldMedia from "@/components/quiz/QuizFieldMedia";
import { CheckCircleIcon, XIcon } from "@/components/icons";
import { radius } from "@/styles/brand.config";

/**
 * The one answer card for a SINGLE_CHOICE / MULTIPLE_CHOICE option (D-187), shared
 * by the top-level question (`QuizQuestionItem`) and the same type nested as a GROUP
 * child (`GroupField`) — which used to carry its own thinner copy, so an identical
 * question looked different depending on whether it sat inside a group.
 *
 * The whole card is the click target (a `<label>`), so the native Radio/Checkbox
 * still drives keyboard + AT selection. After grading, the caller (`QuizQuestionItem`)
 * reveals the full answer key: the correct option(s) always render `state="correct"`
 * — even when the learner didn't pick them — and a picked wrong option renders
 * `state="wrong"` (D-213 follow-up; previously un-picked options stayed neutral).
 */
export default function ChoiceOptionCard({
  text,
  description,
  mediaUrl,
  mediaKind,
  checked,
  multiple,
  disabled,
  state,
  onToggle,
}: {
  text: string;
  /** Second line under `text` — used by assignment CHOICE options (D-420). Absent ⇒ DOM unchanged. */
  description?: string;
  mediaUrl?: string | null;
  mediaKind?: string | null;
  checked: boolean;
  /** Multiple-answer → checkbox; single-answer → radio. */
  multiple: boolean;
  disabled: boolean;
  /** Set once graded, and only for a picked option. */
  state?: "correct" | "wrong";
  onToggle: () => void;
}) {
  return (
    // No onClick on the label: the click lands on the wrapped input, whose onChange
    // fires once. Handling both would double-toggle a checkbox back to its old value.
    <Box
      component="label"
      sx={(theme) => {
        const p = (theme.vars || theme).palette;
        const edge =
          state === "correct"
            ? p.success.main
            : state === "wrong"
              ? p.error.main
              : checked
                ? p.primary.main
                : p.divider;
        const tint =
          state === "correct"
            ? `rgba(${p.success.mainChannel} / 0.08)`
            : state === "wrong"
              ? `rgba(${p.error.mainChannel} / 0.08)`
              : checked
                ? `rgba(${p.primary.mainChannel} / 0.06)`
                : "transparent";
        return {
          display: "flex",
          alignItems: "center",
          gap: 1,
          p: 1.25,
          border: "1.5px solid",
          borderColor: edge,
          borderRadius: `${radius.sm}px`,
          bgcolor: tint,
          cursor: disabled ? "default" : "pointer",
          transition: "border-color 0.15s ease, background-color 0.15s ease",
          "&:hover":
            disabled || state || checked
              ? undefined
              : { bgcolor: "action.hover", borderColor: p.text.disabled },
        };
      }}
    >
      {/* Đ-7 KIỂM RỒI, KHÔNG PHẢI BUG: ô tích này đã có tên khả truy cập, vì
          thẻ bọc ngoài là `component="label"` nên CẢ thẻ — gồm chữ đáp án —
          nằm trong `<label>`. `getByRole("radio", { name: <nội dung> })` khớp.
          Đừng thêm `aria-label`/`aria-labelledby` ở đây: nó sẽ ĐÈ tên lấy từ
          nội dung và làm đáp án có công thức đọc thành LaTeX thô. */}
      {multiple ? (
        <Checkbox checked={checked} disabled={disabled} onChange={onToggle} sx={{ p: 0 }} />
      ) : (
        <Radio checked={checked} disabled={disabled} onChange={onToggle} sx={{ p: 0 }} />
      )}
      <Box
        sx={{
          flex: 1,
          fontSize: { xs: "0.875rem", sm: "0.9375rem", md: "1rem" },
          ...(state && {
            fontWeight: 600,
            color: state === "correct" ? "success.main" : "error.main",
          }),
        }}
      >
        <MathText text={text} />
        {description ? (
          <Typography
            component="span"
            variant="body2"
            data-choice-description=""
            sx={{ display: "block", mt: 0.25, color: "text.secondary", whiteSpace: "pre-wrap" }}
          >
            {description}
          </Typography>
        ) : null}
        <QuizFieldMedia media={{ mediaUrl, mediaKind }} maxHeight={160} />
      </Box>
      {state === "correct" ? (
        <CheckCircleIcon size={18} animate="draw" sx={{ color: "success.main" }} />
      ) : state === "wrong" ? (
        <XIcon size={18} sx={{ color: "error.main" }} />
      ) : null}
    </Box>
  );
}
