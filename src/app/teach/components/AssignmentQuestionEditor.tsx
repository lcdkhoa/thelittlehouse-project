"use client";

import {
  Box,
  IconButton,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { ChevronIcon, LockIcon, PlusIcon, TrashIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernField from "@/components/ModernField";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  MAX_CHOICE_OPTIONS,
  MIN_CHOICE_OPTIONS,
  type AssignmentChoiceConfig,
  type AssignmentChoiceOption,
  type AssignmentQuestion,
} from "@/lib/assignment-questions";
import { tokens } from "@/styles/color";

export interface AssignmentQuestionEditorProps {
  question: AssignmentQuestion;
  index: number;
  total: number;
  onPatch: (p: Partial<AssignmentQuestion>) => void;
  onSetInputKind: (kind: AssignmentQuestion["inputKind"]) => void;
  onPatchChoice: (fn: (c: AssignmentChoiceConfig) => AssignmentChoiceConfig) => void;
  onPatchOption: (j: number, p: Partial<AssignmentChoiceOption>) => void;
  onNewOption: () => AssignmentChoiceOption;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}

const numOrUndefined = (raw: string) => {
  const n = Number(raw);
  return raw.trim() === "" || Number.isNaN(n) ? undefined : Math.max(0, n);
};

export default function AssignmentQuestionEditor({
  question,
  index,
  total,
  onPatch,
  onSetInputKind,
  onPatchChoice,
  onPatchOption,
  onNewOption,
  onMove,
  onRemove,
}: AssignmentQuestionEditorProps) {
  const { t } = useTranslation();

  const showLimits = question.inputKind !== "CHOICE" || question.choice?.explainLabel !== undefined;

  return (
    <Paper
      variant="outlined"
      role="group"
      aria-labelledby={`assignment-q${index}-heading`}
      sx={{ p: { xs: 2, md: 3 }, borderRadius: `${tokens.radius.md}px` }}
    >
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          mb: 2,
        }}
      >
        <Typography id={`assignment-q${index}-heading`} variant="h6" sx={{ fontWeight: 700 }}>
          {t("teach.assignment.questionIndex", { index: index + 1 })}
        </Typography>

        <Stack direction="row" spacing={0.5}>
          <IconButton
            size="small"
            aria-label={t("teach.assignment.moveUp")}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ChevronIcon size={18} sx={{ transform: "rotate(90deg)" }} />
          </IconButton>
          <IconButton
            size="small"
            aria-label={t("teach.assignment.moveDown")}
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            <ChevronIcon size={18} sx={{ transform: "rotate(-90deg)" }} />
          </IconButton>
          <IconButton
            size="small"
            color="error"
            aria-label={t("teach.assignment.removeQuestion")}
            onClick={onRemove}
          >
            <TrashIcon size={18} />
          </IconButton>
        </Stack>
      </Stack>

      {/* Nhóm 1: Đề bài */}
      <Typography
        component="h4"
        variant="subtitle1"
        sx={{ fontWeight: 700, color: "primary.dark", mb: 1 }}
      >
        {t("teach.assignment.groupPrompt")}
      </Typography>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1fr) 120px" },
          gap: 2,
          alignItems: "start",
        }}
      >
        <ModernTextField
          id={`assignment-q${index}-prompt`}
          label={t("teach.assignment.questionPrompt")}
          labelPlacement="above"
          required
          fullWidth
          multiline
          minRows={2}
          helperText={t("teach.assignment.promptHelper")}
          value={question.prompt}
          onChange={(e) => onPatch({ prompt: e.target.value })}
        />
        <ModernTextField
          id={`assignment-q${index}-points`}
          label={t("teach.assignment.questionPoints")}
          labelPlacement="above"
          required
          type="number"
          fullWidth
          value={question.maxPoints}
          onChange={(e) => onPatch({ maxPoints: Math.max(0, Number(e.target.value)) })}
        />
      </Box>

      <Box sx={{ mt: 1.5 }}>
        <ModernTextField
          id={`assignment-q${index}-context`}
          label={t("teach.assignment.questionContext")}
          labelPlacement="above"
          fullWidth
          multiline
          minRows={2}
          value={question.context ?? ""}
          onChange={(e) => onPatch({ context: e.target.value || undefined })}
        />
      </Box>

      {/* Nhóm 2: Cách trả lời */}
      <Typography
        component="h4"
        variant="subtitle1"
        sx={{ fontWeight: 700, color: "primary.dark", mt: 2.5, mb: 1 }}
      >
        {t("teach.assignment.groupAnswer")}
      </Typography>

      <Stack direction={{ xs: "column", sm: "row" }} sx={{ flexWrap: "wrap", gap: 2 }}>
        <ModernField
          id={`assignment-q${index}-input-kind`}
          label={t("teach.assignment.questionInputKind")}
        >
          <ToggleButtonGroup
            exclusive
            size="small"
            color="primary"
            value={question.inputKind}
            onChange={(_, v: AssignmentQuestion["inputKind"] | null) =>
              v ? onSetInputKind(v) : undefined
            }
          >
            <ToggleButton value="SHORT">{t("teach.assignment.inputKindShort")}</ToggleButton>
            <ToggleButton value="LONG">{t("teach.assignment.inputKindLong")}</ToggleButton>
            <ToggleButton value="CHOICE">{t("teach.assignment.inputKindChoice")}</ToggleButton>
          </ToggleButtonGroup>
        </ModernField>

        {showLimits ? (
          <>
            <Box sx={{ width: 110 }}>
              <ModernTextField
                id={`assignment-q${index}-min-words`}
                label={t("teach.assignment.minWords")}
                labelPlacement="above"
                type="number"
                fullWidth
                value={question.minWords ?? ""}
                onChange={(e) => onPatch({ minWords: numOrUndefined(e.target.value) })}
              />
            </Box>
            <Box sx={{ width: 110 }}>
              <ModernTextField
                id={`assignment-q${index}-max-words`}
                label={t("teach.assignment.maxWords")}
                labelPlacement="above"
                type="number"
                fullWidth
                value={question.maxWords ?? ""}
                onChange={(e) => onPatch({ maxWords: numOrUndefined(e.target.value) })}
              />
            </Box>
            <Box sx={{ width: 110 }}>
              <ModernTextField
                id={`assignment-q${index}-min-chars`}
                label={t("teach.assignment.minChars")}
                labelPlacement="above"
                type="number"
                fullWidth
                value={question.minChars ?? ""}
                onChange={(e) => onPatch({ minChars: numOrUndefined(e.target.value) })}
              />
            </Box>
            <Box sx={{ width: 110 }}>
              <ModernTextField
                id={`assignment-q${index}-max-chars`}
                label={t("teach.assignment.maxChars")}
                labelPlacement="above"
                type="number"
                fullWidth
                value={question.maxChars ?? ""}
                onChange={(e) => onPatch({ maxChars: numOrUndefined(e.target.value) })}
              />
            </Box>
          </>
        ) : null}
      </Stack>

      {question.inputKind === "CHOICE" && question.choice ? (
        <Box sx={{ mt: 2, display: "flex", flexDirection: "column", gap: 1.5 }}>
          <ModernToggle
            id={`assignment-q${index}-choice-multiple`}
            checked={question.choice.multiple}
            onChange={(e) => onPatchChoice((ch) => ({ ...ch, multiple: e.target.checked }))}
            label={t("teach.assignment.choiceMultiple")}
          />

          <Stack spacing={1}>
            {question.choice.options.map((opt, j) => (
              <Stack key={opt.id} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <ModernTextField
                  id={`assignment-q${index}-opt${j}-text`}
                  label={t("teach.assignment.choiceOptionText", { index: j + 1 })}
                  labelPlacement="above"
                  required
                  fullWidth
                  value={opt.text}
                  onChange={(e) => onPatchOption(j, { text: e.target.value })}
                />
                <ModernTextField
                  id={`assignment-q${index}-opt${j}-desc`}
                  label={t("teach.assignment.choiceOptionDescription")}
                  labelPlacement="above"
                  fullWidth
                  value={opt.description ?? ""}
                  onChange={(e) => onPatchOption(j, { description: e.target.value || undefined })}
                />
                <IconButton
                  size="small"
                  color="error"
                  aria-label={t("teach.assignment.removeOption", { index: j + 1 })}
                  disabled={question.choice.options.length <= MIN_CHOICE_OPTIONS}
                  onClick={() =>
                    onPatchChoice((ch) => ({
                      ...ch,
                      options: ch.options.filter((_, k) => k !== j),
                    }))
                  }
                  sx={{ mt: 3 }}
                >
                  <TrashIcon size={18} />
                </IconButton>
              </Stack>
            ))}
          </Stack>

          <Box>
            <ModernButton
              size="small"
              buttonVariant="ghost"
              startIcon={<PlusIcon size={16} />}
              disabled={question.choice.options.length >= MAX_CHOICE_OPTIONS}
              onClick={() =>
                onPatchChoice((ch) => ({
                  ...ch,
                  options: [...ch.options, onNewOption()],
                }))
              }
            >
              {t("teach.assignment.addOption")}
            </ModernButton>
          </Box>

          <Box sx={{ mt: 0.5 }}>
            <ModernToggle
              id={`assignment-q${index}-choice-allow-other`}
              checked={question.choice.allowOther}
              onChange={(e) =>
                onPatchChoice((ch) => ({
                  ...ch,
                  allowOther: e.target.checked,
                  otherLabel: e.target.checked ? ch.otherLabel : undefined,
                }))
              }
              label={t("teach.assignment.choiceAllowOther")}
            />
            {question.choice.allowOther ? (
              <ModernTextField
                id={`assignment-q${index}-choice-other-label`}
                label={t("teach.assignment.choiceOtherLabel")}
                labelPlacement="above"
                required
                fullWidth
                value={question.choice.otherLabel ?? ""}
                onChange={(e) => onPatchChoice((ch) => ({ ...ch, otherLabel: e.target.value }))}
              />
            ) : null}
          </Box>

          <Box sx={{ mt: 0.5 }}>
            <ModernToggle
              id={`assignment-q${index}-choice-explain`}
              checked={question.choice.explainLabel !== undefined}
              onChange={(e) =>
                onPatchChoice((ch) => ({
                  ...ch,
                  explainLabel: e.target.checked
                    ? t("teach.assignment.explainLabelDefault")
                    : undefined,
                }))
              }
              label={t("teach.assignment.choiceExplain")}
            />
            {question.choice.explainLabel !== undefined ? (
              <ModernTextField
                id={`assignment-q${index}-explain-label`}
                label={t("teach.assignment.choiceExplainLabel")}
                labelPlacement="above"
                required
                fullWidth
                value={question.choice.explainLabel}
                onChange={(e) => onPatchChoice((ch) => ({ ...ch, explainLabel: e.target.value }))}
              />
            ) : null}
          </Box>
        </Box>
      ) : null}

      <Box sx={{ mt: 1.5 }}>
        <ModernTextField
          id={`assignment-q${index}-hint`}
          label={t("teach.assignment.questionHint")}
          labelPlacement="above"
          fullWidth
          multiline
          minRows={1}
          value={question.hint ?? ""}
          onChange={(e) => onPatch({ hint: e.target.value || undefined })}
        />
      </Box>

      {/* Nhóm 3: Đáp án tham khảo */}
      <Box
        component="fieldset"
        sx={{
          m: 0,
          mt: 2,
          p: 2,
          border: 1,
          borderColor: "divider",
          borderRadius: `${tokens.radius.md}px`,
          bgcolor: "action.hover",
        }}
      >
        <Box
          component="legend"
          sx={{
            px: 0.5,
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            typography: "subtitle1",
            fontWeight: 700,
          }}
        >
          <LockIcon size={16} />
          {t("teach.assignment.groupAnswerKey")}
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
          {t("teach.assignment.answerKeyHelper")}
        </Typography>
        <Box>
          <ModernTextField
            id={`assignment-q${index}-sample`}
            label={t("teach.assignment.questionSample")}
            labelPlacement="above"
            fullWidth
            multiline
            minRows={2}
            placeholder={t("teach.assignment.questionSamplePlaceholder")}
            value={question.sample ?? ""}
            onChange={(e) => onPatch({ sample: e.target.value || undefined })}
          />
        </Box>
        <Box sx={{ mt: 1.5 }}>
          <ModernTextField
            id={`assignment-q${index}-explanation`}
            label={t("teach.assignment.questionExplanation")}
            labelPlacement="above"
            fullWidth
            multiline
            minRows={2}
            value={question.explanation ?? ""}
            onChange={(e) => onPatch({ explanation: e.target.value || undefined })}
          />
        </Box>
      </Box>
    </Paper>
  );
}
