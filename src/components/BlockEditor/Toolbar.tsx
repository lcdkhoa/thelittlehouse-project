"use client";

import {
  Code,
  DataObject,
  IntegrationInstructionsOutlined,
  LockOutlined,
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
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  TableChartOutlined,
  Undo,
  VideocamOutlined,
} from "@mui/icons-material";
import { Box, Divider, IconButton, ToggleButton, Tooltip } from "@mui/material";
import type { Editor } from "@tiptap/react";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useState } from "react";
import EmbedUrlDialog from "@/components/Media/EmbedUrlDialog";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import VideoUrlDialog from "@/components/Media/VideoUrlDialog";
import { FEATURES } from "@/configs/features";
import { useTranslation } from "@/contexts/LocaleContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import ColorMenu from "./richText/ColorMenu";
import MathButton from "./richText/MathButton";
import SymbolPicker from "./richText/SymbolPicker";

/** MUI toolbar for the block editor. Reflects active marks/nodes reactively. */
export default function Toolbar({ editor }: { editor: Editor | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [, force] = useReducer((x) => x + 1, 0);
  const [media, setMedia] = useState<null | "image" | "video" | "embed">(null);
  // Gate THƯƠNG MẠI, resolve trên tier CHỦ KHOÁ (D-219) — không phải actor, nếu
  // không thì co-teacher tier khác chủ khoá sẽ thấy ổ khoá sai. Server KHÔNG
  // kiểm key này (quyết định owner, spec 2026-08-04 §6.2/§9.6); server chỉ kiểm
  // allowlist. Fail-closed false khi không có provider.
  const canEmbed = useOwnerFeature(FEATURES.EXTERNAL_EMBED);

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
          // Keep the editor's selection: prevent the button from stealing focus
          // on mouse-down, otherwise the first click applies the command to a
          // collapsed/empty selection and appears to do nothing.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClick}
          disabled={disabled}
          sx={{
            color: active ? "primary.main" : "text.secondary",
            bgcolor: active ? "action.selected" : "transparent",
          }}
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
        // Match the card's rounded top corners now that the card no longer clips
        // with overflow:hidden (required for the sticky behaviour below to work).
        borderTopLeftRadius: "inherit",
        borderTopRightRadius: "inherit",
        position: "sticky",
        top: 0,
        bgcolor: "background.paper",
        zIndex: 2,
      }}
    >
      <Btn
        title={t("editor.toolbar.undo")}
        onClick={() => editor.chain().focus().undo().run()}
        disabled={!editor.can().undo()}
      >
        <Undo fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.redo")}
        onClick={() => editor.chain().focus().redo().run()}
        disabled={!editor.can().redo()}
      >
        <Redo fontSize="small" />
      </Btn>
      <Sep />

      {([1, 2, 3] as const).map((level) => (
        <Tooltip key={level} title={t(`editor.toolbar.heading${level}`)}>
          <ToggleButton
            value={`h${level}`}
            size="small"
            selected={editor.isActive("heading", { level })}
            onMouseDown={(e) => e.preventDefault()}
            onChange={() => editor.chain().focus().toggleHeading({ level }).run()}
            sx={{ border: 0, px: 1, py: 0.25, fontSize: 13, fontWeight: 700 }}
          >
            H{level}
          </ToggleButton>
        </Tooltip>
      ))}
      <Sep />

      <Btn
        title={t("editor.toolbar.bold")}
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <FormatBold fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.italic")}
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <FormatItalic fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.strike")}
        active={editor.isActive("strike")}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <StrikethroughS fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.inlineCode")}
        active={editor.isActive("code")}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <Code fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.subscript")}
        active={editor.isActive("subscript")}
        onClick={() => editor.chain().focus().toggleSubscript().run()}
      >
        <SubscriptIcon fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.superscript")}
        active={editor.isActive("superscript")}
        onClick={() => editor.chain().focus().toggleSuperscript().run()}
      >
        <SuperscriptIcon fontSize="small" />
      </Btn>
      <Sep />

      <ColorMenu editor={editor} kind="text" />
      <ColorMenu editor={editor} kind="highlight" />
      <SymbolPicker editor={editor} />
      <MathButton editor={editor} />
      <Sep />

      <Btn
        title={t("editor.toolbar.bulletList")}
        active={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <FormatListBulleted fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.orderedList")}
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <FormatListNumbered fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.blockquote")}
        active={editor.isActive("blockquote")}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <FormatQuote fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.codeBlock")}
        active={editor.isActive("codeBlock")}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        <DataObject fontSize="small" />
      </Btn>
      <Sep />

      <Btn
        title={t("editor.toolbar.alignLeft")}
        active={editor.isActive({ textAlign: "left" })}
        onClick={() => editor.chain().focus().setTextAlign("left").run()}
      >
        <FormatAlignLeft fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.alignCenter")}
        active={editor.isActive({ textAlign: "center" })}
        onClick={() => editor.chain().focus().setTextAlign("center").run()}
      >
        <FormatAlignCenter fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.alignRight")}
        active={editor.isActive({ textAlign: "right" })}
        onClick={() => editor.chain().focus().setTextAlign("right").run()}
      >
        <FormatAlignRight fontSize="small" />
      </Btn>
      <Sep />

      <Btn
        title={t("editor.toolbar.callout")}
        onClick={() =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "callout",
              attrs: { type: "info" },
              content: [{ type: "paragraph" }],
            })
            .run()
        }
      >
        <LightbulbOutlined fontSize="small" />
      </Btn>
      <Btn title={t("editor.toolbar.image")} onClick={() => setMedia("image")}>
        <ImageOutlined fontSize="small" />
      </Btn>
      <Btn title={t("editor.toolbar.video")} onClick={() => setMedia("video")}>
        <VideocamOutlined fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.table")}
        onClick={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
      >
        <TableChartOutlined fontSize="small" />
      </Btn>
      <Btn
        title={t("editor.toolbar.horizontalRule")}
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
      >
        <HorizontalRuleIcon fontSize="small" />
      </Btn>
      <Btn
        title={canEmbed ? t("editor.embed.dialogTitle") : t("editor.embed.locked")}
        onClick={() => (canEmbed ? setMedia("embed") : router.push("/upgrade"))}
      >
        {canEmbed ? (
          <IntegrationInstructionsOutlined fontSize="small" />
        ) : (
          <LockOutlined fontSize="small" />
        )}
      </Btn>

      <ImagePickerDialog
        open={media === "image"}
        onClose={() => setMedia(null)}
        withMeta
        onSelect={(img) => {
          editor
            .chain()
            .focus()
            .insertContent({
              type: "contentImage",
              attrs: { src: img.url, alt: img.alt, caption: img.caption },
            })
            .run();
          setMedia(null);
        }}
      />
      <VideoUrlDialog
        open={media === "video"}
        onClose={() => setMedia(null)}
        onSelect={(v) => {
          editor
            .chain()
            .focus()
            .insertContent({ type: "videoEmbed", attrs: { url: v.url, caption: v.caption } })
            .run();
          setMedia(null);
        }}
      />
      <EmbedUrlDialog
        open={media === "embed"}
        onClose={() => setMedia(null)}
        onSelect={(v) => {
          editor
            .chain()
            .focus()
            .insertContent({
              type: "externalEmbed",
              attrs: { url: v.url, title: v.title, caption: v.caption },
            })
            .run();
          setMedia(null);
        }}
      />
    </Box>
  );
}

function Sep() {
  return <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />;
}
