"use client";

import {
  Code,
  DataObject,
  FormatAlignCenter,
  FormatAlignLeft,
  FormatAlignRight,
  FormatBold,
  FormatItalic,
  FormatListBulleted,
  FormatListNumbered,
  FormatQuote,
  HorizontalRule as HorizontalRuleIcon,
  ImageOutlined,
  LightbulbOutlined,
  Redo,
  StrikethroughS,
  TableChartOutlined,
  Undo,
  VideocamOutlined,
} from "@mui/icons-material";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Stack,
  TextField,
  ToggleButton,
  Tooltip,
} from "@mui/material";
import type { Editor } from "@tiptap/react";
import { useEffect, useReducer, useState } from "react";

/** MUI toolbar for the block editor. Reflects active marks/nodes reactively. */
export default function Toolbar({ editor }: { editor: Editor | null }) {
  const [, force] = useReducer((x) => x + 1, 0);
  const [media, setMedia] = useState<null | "image" | "video">(null);

  useEffect(() => {
    if (!editor) return;
    const update = () => force();
    editor.on("transaction", update);
    return () => {
      editor.off("transaction", update);
    };
  }, [editor]);

  if (!editor) return null;

  const Btn = ({
    title,
    active,
    onClick,
    children,
    disabled,
  }: {
    title: string;
    active?: boolean;
    onClick: () => void;
    children: React.ReactNode;
    disabled?: boolean;
  }) => (
    <Tooltip title={title}>
      <span>
        <IconButton
          size="small"
          onClick={onClick}
          disabled={disabled}
          sx={{ color: active ? "primary.main" : "text.secondary", bgcolor: active ? "action.selected" : "transparent" }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );

  return (
    <Box
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 0.25,
        p: 1,
        borderBottom: "1px solid",
        borderColor: "divider",
        position: "sticky",
        top: 0,
        bgcolor: "background.paper",
        zIndex: 2,
      }}
    >
      <Btn title="Hoàn tác" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}>
        <Undo fontSize="small" />
      </Btn>
      <Btn title="Làm lại" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}>
        <Redo fontSize="small" />
      </Btn>
      <Sep />

      {([1, 2, 3] as const).map((level) => (
        <ToggleButton
          key={level}
          value={`h${level}`}
          size="small"
          selected={editor.isActive("heading", { level })}
          onChange={() => editor.chain().focus().toggleHeading({ level }).run()}
          sx={{ border: 0, px: 1, py: 0.25, fontSize: 13, fontWeight: 700 }}
        >
          H{level}
        </ToggleButton>
      ))}
      <Sep />

      <Btn title="Đậm" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
        <FormatBold fontSize="small" />
      </Btn>
      <Btn title="Nghiêng" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <FormatItalic fontSize="small" />
      </Btn>
      <Btn title="Gạch ngang" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}>
        <StrikethroughS fontSize="small" />
      </Btn>
      <Btn title="Mã inline" active={editor.isActive("code")} onClick={() => editor.chain().focus().toggleCode().run()}>
        <Code fontSize="small" />
      </Btn>
      <Sep />

      <Btn title="Danh sách" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        <FormatListBulleted fontSize="small" />
      </Btn>
      <Btn title="Danh sách số" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        <FormatListNumbered fontSize="small" />
      </Btn>
      <Btn title="Trích dẫn" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        <FormatQuote fontSize="small" />
      </Btn>
      <Btn title="Khối mã" active={editor.isActive("codeBlock")} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
        <DataObject fontSize="small" />
      </Btn>
      <Sep />

      <Btn title="Căn trái" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}>
        <FormatAlignLeft fontSize="small" />
      </Btn>
      <Btn title="Căn giữa" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}>
        <FormatAlignCenter fontSize="small" />
      </Btn>
      <Btn title="Căn phải" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}>
        <FormatAlignRight fontSize="small" />
      </Btn>
      <Sep />

      <Btn
        title="Callout"
        onClick={() =>
          editor
            .chain()
            .focus()
            .insertContent({ type: "callout", attrs: { type: "info" }, content: [{ type: "paragraph" }] })
            .run()
        }
      >
        <LightbulbOutlined fontSize="small" />
      </Btn>
      <Btn title="Ảnh" onClick={() => setMedia("image")}>
        <ImageOutlined fontSize="small" />
      </Btn>
      <Btn title="Video" onClick={() => setMedia("video")}>
        <VideocamOutlined fontSize="small" />
      </Btn>
      <Btn title="Bảng" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
        <TableChartOutlined fontSize="small" />
      </Btn>
      <Btn title="Đường kẻ" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
        <HorizontalRuleIcon fontSize="small" />
      </Btn>

      <MediaDialog
        kind={media}
        onClose={() => setMedia(null)}
        onInsert={(attrs) => {
          if (media === "image") {
            editor.chain().focus().insertContent({ type: "contentImage", attrs }).run();
          } else if (media === "video") {
            editor.chain().focus().insertContent({ type: "videoEmbed", attrs }).run();
          }
          setMedia(null);
        }}
      />
    </Box>
  );
}

function Sep() {
  return <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />;
}

function MediaDialog({
  kind,
  onClose,
  onInsert,
}: {
  kind: null | "image" | "video";
  onClose: () => void;
  onInsert: (attrs: Record<string, string>) => void;
}) {
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const isImage = kind === "image";

  useEffect(() => {
    if (kind) {
      setUrl("");
      setCaption("");
    }
  }, [kind]);

  return (
    <Dialog open={kind !== null} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{isImage ? "Chèn ảnh" : "Chèn video"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label={isImage ? "URL ảnh" : "URL video (YouTube/Vimeo/MP4)"}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            fullWidth
            autoFocus
          />
          <TextField label="Chú thích (tuỳ chọn)" value={caption} onChange={(e) => setCaption(e.target.value)} fullWidth />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button
          variant="contained"
          disabled={!url.trim()}
          onClick={() => onInsert(isImage ? { src: url.trim(), alt: caption, caption } : { url: url.trim(), caption })}
        >
          Chèn
        </Button>
      </DialogActions>
    </Dialog>
  );
}
