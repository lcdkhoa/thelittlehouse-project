"use client";

import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BoldIcon,
  BulletListIcon,
  CodeIcon,
  BracesIcon,
  DividerIcon,
  ExternalLinkIcon,
  ImageIcon,
  ItalicIcon,
  LightbulbIcon,
  LockIcon,
  MoreVertIcon,
  NumberedListIcon,
  QuoteIcon,
  RedoIcon,
  StrikethroughIcon,
  SubscriptIcon,
  SuperscriptIcon,
  TableIcon,
  UndoIcon,
  VideoIcon,
} from "@/components/icons";
import {
  Box,
  Button,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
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
  const [textStyleAnchor, setTextStyleAnchor] = useState<null | HTMLElement>(null);
  const [alignAnchor, setAlignAnchor] = useState<null | HTMLElement>(null);
  const [insertAnchor, setInsertAnchor] = useState<null | HTMLElement>(null);
  const [moreAnchor, setMoreAnchor] = useState<null | HTMLElement>(null);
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

  const currentTextStyleLabel = editor.isActive("heading", { level: 1 })
    ? "H1"
    : editor.isActive("heading", { level: 2 })
      ? "H2"
      : editor.isActive("heading", { level: 3 })
        ? "H3"
        : t("editor.toolbar.paragraph");

  const AlignCurrentIcon = editor.isActive({ textAlign: "center" })
    ? AlignCenterIcon
    : editor.isActive({ textAlign: "right" })
      ? AlignRightIcon
      : AlignLeftIcon;

  return (
    <Box
      sx={{
        display: "flex",
        flexWrap: "nowrap",
        overflowX: "auto",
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
        "& > *": { flexShrink: 0 },
      }}
    >
      <Btn
        title={t("editor.toolbar.undo")}
        onClick={() => editor.chain().focus().undo().run()}
        disabled={!editor.can().undo()}
      >
        <UndoIcon size={20} />
      </Btn>
      <Btn
        title={t("editor.toolbar.redo")}
        onClick={() => editor.chain().focus().redo().run()}
        disabled={!editor.can().redo()}
      >
        <RedoIcon size={20} />
      </Btn>
      <Sep />

      <Tooltip title={t("editor.toolbar.textStyle")}>
        <Button
          size="small"
          aria-label={t("editor.toolbar.textStyle")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => setTextStyleAnchor(e.currentTarget)}
          sx={{
            color: "text.primary",
            fontWeight: 600,
            minWidth: 0,
            px: 1,
            whiteSpace: "nowrap",
            textTransform: "none",
          }}
        >
          {currentTextStyleLabel} ▾
        </Button>
      </Tooltip>
      <Menu
        anchorEl={textStyleAnchor}
        open={Boolean(textStyleAnchor)}
        onClose={() => setTextStyleAnchor(null)}
      >
        <MenuItem
          selected={
            !editor.isActive("heading", { level: 1 }) &&
            !editor.isActive("heading", { level: 2 }) &&
            !editor.isActive("heading", { level: 3 })
          }
          onClick={() => {
            editor.chain().focus().setParagraph().run();
            setTextStyleAnchor(null);
          }}
        >
          <ListItemText>{t("editor.toolbar.paragraph")}</ListItemText>
        </MenuItem>
        {([1, 2, 3] as const).map((level) => (
          <MenuItem
            key={level}
            selected={editor.isActive("heading", { level })}
            onClick={() => {
              editor.chain().focus().toggleHeading({ level }).run();
              setTextStyleAnchor(null);
            }}
          >
            <ListItemText>{t(`editor.toolbar.heading${level}`)}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
      <Sep />

      <Btn
        title={t("editor.toolbar.bold")}
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <BoldIcon size={20} />
      </Btn>
      <Btn
        title={t("editor.toolbar.italic")}
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <ItalicIcon size={20} />
      </Btn>
      <Btn
        title={t("editor.toolbar.strike")}
        active={editor.isActive("strike")}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <StrikethroughIcon size={20} />
      </Btn>
      <Btn
        title={t("editor.toolbar.inlineCode")}
        active={editor.isActive("code")}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <CodeIcon size={20} />
      </Btn>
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
        <BulletListIcon size={20} />
      </Btn>
      <Btn
        title={t("editor.toolbar.orderedList")}
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <NumberedListIcon size={20} />
      </Btn>
      <Btn
        title={t("editor.toolbar.blockquote")}
        active={editor.isActive("blockquote")}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <QuoteIcon size={20} />
      </Btn>
      <Tooltip title={t("editor.toolbar.align")}>
        <Button
          size="small"
          aria-label={t("editor.toolbar.align")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => setAlignAnchor(e.currentTarget)}
          sx={{
            color: "text.secondary",
            minWidth: 0,
            px: 0.75,
            whiteSpace: "nowrap",
          }}
        >
          <AlignCurrentIcon size={20} /> ▾
        </Button>
      </Tooltip>
      <Menu anchorEl={alignAnchor} open={Boolean(alignAnchor)} onClose={() => setAlignAnchor(null)}>
        <MenuItem
          selected={editor.isActive({ textAlign: "left" })}
          onClick={() => {
            editor.chain().focus().setTextAlign("left").run();
            setAlignAnchor(null);
          }}
        >
          <ListItemIcon>
            <AlignLeftIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.alignLeft")}</ListItemText>
        </MenuItem>
        <MenuItem
          selected={editor.isActive({ textAlign: "center" })}
          onClick={() => {
            editor.chain().focus().setTextAlign("center").run();
            setAlignAnchor(null);
          }}
        >
          <ListItemIcon>
            <AlignCenterIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.alignCenter")}</ListItemText>
        </MenuItem>
        <MenuItem
          selected={editor.isActive({ textAlign: "right" })}
          onClick={() => {
            editor.chain().focus().setTextAlign("right").run();
            setAlignAnchor(null);
          }}
        >
          <ListItemIcon>
            <AlignRightIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.alignRight")}</ListItemText>
        </MenuItem>
      </Menu>
      <Sep />

      <Btn title={t("editor.toolbar.image")} onClick={() => setMedia("image")}>
        <ImageIcon size={20} />
      </Btn>
      <Tooltip title={t("editor.toolbar.insert")}>
        <Button
          size="small"
          aria-label={t("editor.toolbar.insert")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => setInsertAnchor(e.currentTarget)}
          sx={{
            color: "text.primary",
            fontWeight: 600,
            minWidth: 0,
            px: 1,
            whiteSpace: "nowrap",
            textTransform: "none",
          }}
        >
          {t("editor.toolbar.insert")} ▾
        </Button>
      </Tooltip>
      <Menu
        anchorEl={insertAnchor}
        open={Boolean(insertAnchor)}
        onClose={() => setInsertAnchor(null)}
      >
        <MenuItem
          onClick={() => {
            setInsertAnchor(null);
            setMedia("video");
          }}
        >
          <ListItemIcon>
            <VideoIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.video")}</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
            setInsertAnchor(null);
          }}
        >
          <ListItemIcon>
            <TableIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.table")}</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            editor
              .chain()
              .focus()
              .insertContent({
                type: "callout",
                attrs: { type: "info" },
                content: [{ type: "paragraph" }],
              })
              .run();
            setInsertAnchor(null);
          }}
        >
          <ListItemIcon>
            <LightbulbIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.callout")}</ListItemText>
        </MenuItem>
        <MenuItem
          selected={editor.isActive("codeBlock")}
          onClick={() => {
            editor.chain().focus().toggleCodeBlock().run();
            setInsertAnchor(null);
          }}
        >
          <ListItemIcon>
            <BracesIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.codeBlock")}</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            editor.chain().focus().setHorizontalRule().run();
            setInsertAnchor(null);
          }}
        >
          <ListItemIcon>
            <DividerIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.horizontalRule")}</ListItemText>
        </MenuItem>
        <Divider />
        <MenuItem
          onClick={() => {
            setInsertAnchor(null);
            if (canEmbed) {
              setMedia("embed");
            } else {
              router.push("/upgrade");
            }
          }}
        >
          <ListItemIcon>
            {canEmbed ? <ExternalLinkIcon size={20} /> : <LockIcon size={20} />}
          </ListItemIcon>
          <ListItemText>
            {canEmbed ? t("editor.embed.dialogTitle") : t("editor.embed.locked")}
          </ListItemText>
        </MenuItem>
      </Menu>

      <Box sx={{ flex: 1 }} />

      <Tooltip title={t("editor.toolbar.more")}>
        <span>
          <IconButton
            size="small"
            aria-label={t("editor.toolbar.more")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => setMoreAnchor(e.currentTarget)}
            sx={{ color: "text.secondary" }}
          >
            <MoreVertIcon size={20} />
          </IconButton>
        </span>
      </Tooltip>
      <Menu anchorEl={moreAnchor} open={Boolean(moreAnchor)} onClose={() => setMoreAnchor(null)}>
        <MenuItem
          selected={editor.isActive("subscript")}
          onClick={() => {
            editor.chain().focus().toggleSubscript().run();
            setMoreAnchor(null);
          }}
        >
          <ListItemIcon>
            <SubscriptIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.subscript")}</ListItemText>
        </MenuItem>
        <MenuItem
          selected={editor.isActive("superscript")}
          onClick={() => {
            editor.chain().focus().toggleSuperscript().run();
            setMoreAnchor(null);
          }}
        >
          <ListItemIcon>
            <SuperscriptIcon size={20} />
          </ListItemIcon>
          <ListItemText>{t("editor.toolbar.superscript")}</ListItemText>
        </MenuItem>
      </Menu>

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
