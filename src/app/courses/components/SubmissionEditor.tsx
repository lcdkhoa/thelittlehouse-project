"use client";

import {
  FormatBold,
  FormatItalic,
  FormatListBulleted,
  FormatListNumbered,
  FormatQuote,
} from "@mui/icons-material";
import { Box, Divider, IconButton, Stack } from "@mui/material";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect } from "react";
import { buildExtensions } from "@/components/BlockEditor/extensions";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Controlled rich-text editor for assignment submissions. Reuses the block
 * editor's Tiptap schema (so the teacher renders it with the same `renderDoc`)
 * but keeps a minimal toolbar — students attach files separately, so no media
 * pickers. Emits the ProseMirror JSON on every edit.
 */
export default function SubmissionEditor({
  initialContent,
  onChange,
  disabled,
}: {
  initialContent: unknown;
  onChange: (json: unknown) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const editor = useEditor({
    editable: !disabled,
    extensions: buildExtensions(t("courses.assignment.textPlaceholder")),
    content: (initialContent as object) ?? "",
    immediatelyRender: false,
    onUpdate: ({ editor: e }) => onChange(e.getJSON()),
  });

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);

  if (!editor) return null;

  const btn = (active: boolean) => ({
    color: active ? "primary.main" : "text.secondary",
    borderRadius: 1,
  });

  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 2,
        bgcolor: "background.paper",
      }}
    >
      {!disabled ? (
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            gap: 0.25,
            px: 1,
            py: 0.5,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          <IconButton
            size="small"
            sx={btn(editor.isActive("bold"))}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <FormatBold fontSize="small" />
          </IconButton>
          <IconButton
            size="small"
            sx={btn(editor.isActive("italic"))}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <FormatItalic fontSize="small" />
          </IconButton>
          <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
          <IconButton
            size="small"
            sx={btn(editor.isActive("bulletList"))}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <FormatListBulleted fontSize="small" />
          </IconButton>
          <IconButton
            size="small"
            sx={btn(editor.isActive("orderedList"))}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <FormatListNumbered fontSize="small" />
          </IconButton>
          <IconButton
            size="small"
            sx={btn(editor.isActive("blockquote"))}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <FormatQuote fontSize="small" />
          </IconButton>
        </Stack>
      ) : null}
      <Box
        sx={{
          px: { xs: 2, md: 2.5 },
          py: 1.5,
          "& .ProseMirror": { outline: "none", minHeight: disabled ? "auto" : 140 },
          "& .ProseMirror p.is-editor-empty:first-of-type::before": {
            content: "attr(data-placeholder)",
            color: "text.disabled",
            float: "left",
            height: 0,
            pointerEvents: "none",
          },
        }}
      >
        <EditorContent editor={editor} />
      </Box>
    </Box>
  );
}
