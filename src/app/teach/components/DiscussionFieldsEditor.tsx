"use client";

import { Box, IconButton, MenuItem, Paper, Stack } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernField from "@/components/ModernField";
import ModernTextField from "@/components/ModernTextField";
import { ChatIcon, ChevronIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  type DiscussionField,
  type DiscussionFieldKind,
  MAX_DISCUSSION_FIELDS,
} from "@/lib/discussion-fields";

export function generateFieldId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID().slice(0, 8);
    } catch {
      // fallback
    }
  }
  return Math.random().toString(36).slice(2, 10);
}

export interface DiscussionFieldsEditorProps {
  value: DiscussionField[];
  onChange(next: DiscussionField[]): void;
  error?: string;
}

export default function DiscussionFieldsEditor({
  value,
  onChange,
  error,
}: DiscussionFieldsEditorProps) {
  const { t } = useTranslation();

  const handleAdd = () => {
    if (value.length >= MAX_DISCUSSION_FIELDS) return;
    const newField: DiscussionField = {
      id: generateFieldId(),
      label: "",
      kind: "TEXT",
    };
    onChange([...value, newField]);
  };

  const handleLabelChange = (index: number, label: string) => {
    const next = value.map((f, i) => (i === index ? { ...f, label } : f));
    onChange(next);
  };

  const handleKindChange = (index: number, kind: DiscussionFieldKind) => {
    const next = value.map((f, i) => (i === index ? { ...f, kind } : f));
    onChange(next);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= value.length) return;
    const next = [...value];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChange(next);
  };

  const handleRemove = (index: number) => {
    const next = value.filter((_, i) => i !== index);
    onChange(next);
  };

  return (
    <ModernField
      id="discussion-fields-group"
      label={t("teach.discussionFields.title")}
      hint={t("teach.discussionFields.hint")}
      error={Boolean(error)}
      helperText={error}
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        {value.length === 0 ? (
          <ModernEmptyState
            icon={<ChatIcon size={32} />}
            title={t("teach.discussionFields.emptyTitle")}
            description={t("teach.discussionFields.emptyDesc")}
          />
        ) : (
          <Stack spacing={1.5}>
            {value.map((field, index) => (
              <Paper
                key={field.id}
                variant="outlined"
                sx={{
                  p: 1.5,
                  borderRadius: "var(--lh-radius-md)",
                  borderColor: "divider",
                  bgcolor: "background.paper",
                }}
              >
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1.5}
                  sx={{ alignItems: { sm: "flex-start" } }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <ModernTextField
                      id={`discussion-field-${field.id}-label`}
                      label={t("teach.discussionFields.fieldLabel")}
                      labelPlacement="above"
                      fullWidth
                      value={field.label}
                      onChange={(e) => handleLabelChange(index, e.target.value)}
                    />
                  </Box>

                  <Box sx={{ width: { xs: "100%", sm: 140 } }}>
                    <ModernTextField
                      select
                      id={`discussion-field-${field.id}-kind`}
                      label={t("teach.discussionFields.kind")}
                      labelPlacement="above"
                      fullWidth
                      value={field.kind}
                      onChange={(e) =>
                        handleKindChange(index, e.target.value as DiscussionFieldKind)
                      }
                    >
                      <MenuItem value="TEXT">{t("teach.discussionFields.kindText")}</MenuItem>
                      <MenuItem value="NUMBER">{t("teach.discussionFields.kindNumber")}</MenuItem>
                    </ModernTextField>
                  </Box>

                  <Stack
                    direction="row"
                    spacing={0.5}
                    sx={{
                      alignItems: "center",
                      justifyContent: "flex-end",
                      pt: { sm: 3 },
                    }}
                  >
                    <IconButton
                      size="small"
                      aria-label={t("teach.discussionFields.moveUp")}
                      disabled={index === 0}
                      onClick={() => handleMove(index, -1)}
                    >
                      <ChevronIcon size={18} sx={{ transform: "rotate(180deg)" }} />
                    </IconButton>

                    <IconButton
                      size="small"
                      aria-label={t("teach.discussionFields.moveDown")}
                      disabled={index === value.length - 1}
                      onClick={() => handleMove(index, 1)}
                    >
                      <ChevronIcon size={18} />
                    </IconButton>

                    <IconButton
                      size="small"
                      color="error"
                      aria-label={t("teach.discussionFields.remove")}
                      onClick={() => handleRemove(index)}
                    >
                      <TrashIcon size={18} />
                    </IconButton>
                  </Stack>
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}

        <Box>
          <ModernButton
            buttonVariant="secondary"
            size="small"
            startIcon={<PlusIcon size={16} />}
            disabled={value.length >= MAX_DISCUSSION_FIELDS}
            onClick={handleAdd}
          >
            {t("teach.discussionFields.addField")}
          </ModernButton>
        </Box>
      </Stack>
    </ModernField>
  );
}
