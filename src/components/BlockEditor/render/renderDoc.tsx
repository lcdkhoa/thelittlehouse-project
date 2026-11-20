import { Box, Divider, Typography } from "@mui/material";
import type { ReactNode } from "react";
import Callout, { type CalloutType } from "@/components/content/Callout";
import ContentImage from "@/components/content/ContentImage";
import ExternalEmbed from "@/components/content/ExternalEmbed";
import { imageFrameSx, type ImageAlign } from "@/components/content/imageFrame";
import VideoEmbed from "@/components/content/VideoEmbed";
import { safeHref } from "@/utils/safe-href";
import { ALLOWED_COLOR_VALUES } from "../richText/palette";
import { MathView } from "./renderLatex";

/**
 * Standalone renderer: ProseMirror JSON (produced by the Tiptap editor) → React,
 * reusing the shared Lumen content components. Server-compatible (no "use
 * client") so the player renders lesson bodies on the server. Keep node coverage
 * in sync with src/components/BlockEditor/extensions. See redesign doc §3.
 */

interface PMMark {
  type: string;
  attrs?: Record<string, unknown>;
}
interface PMNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  marks?: PMMark[];
  text?: string;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function renderText(node: PMNode, key: number): ReactNode {
  let el: ReactNode = node.text ?? "";
  for (const mark of node.marks ?? []) {
    switch (mark.type) {
      case "bold":
        el = <strong>{el}</strong>;
        break;
      case "italic":
        el = <em>{el}</em>;
        break;
      case "strike":
        el = <s>{el}</s>;
        break;
      case "underline":
        el = <u>{el}</u>;
        break;
      case "subscript":
        el = <sub>{el}</sub>;
        break;
      case "superscript":
        el = <sup>{el}</sup>;
        break;
      case "textStyle": {
        // Only honour colors from the curated palette (reject crafted styles).
        const c = str(mark.attrs?.color);
        if (ALLOWED_COLOR_VALUES.has(c)) el = <span style={{ color: c }}>{el}</span>;
        break;
      }
      case "highlight": {
        const c = str(mark.attrs?.color);
        if (ALLOWED_COLOR_VALUES.has(c)) {
          el = (
            <Box
              component="mark"
              sx={{ bgcolor: c, color: "inherit", borderRadius: 0.5, px: 0.25 }}
            >
              {el}
            </Box>
          );
        }
        break;
      }
      case "code":
        el = (
          <Box
            component="code"
            sx={{
              px: 0.5,
              py: 0.25,
              borderRadius: 1,
              bgcolor: "action.hover",
              fontFamily: "var(--font-mono)",
              fontSize: "0.9em",
            }}
          >
            {el}
          </Box>
        );
        break;
      case "link": {
        const href = safeHref(mark.attrs?.href);
        if (href !== "#") {
          el = (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {el}
            </a>
          );
        }
        break;
      }
    }
  }
  return <span key={key}>{el}</span>;
}

function renderChildren(nodes?: PMNode[]): ReactNode {
  return (nodes ?? []).map((n, i) => renderNode(n, i));
}

function renderNode(node: PMNode, key: number): ReactNode {
  const align = str(node.attrs?.textAlign, "left") as "left" | "center" | "right";
  switch (node.type) {
    case "paragraph":
      return (
        <Typography
          key={key}
          variant="body1"
          sx={{
            mb: 2,
            textAlign: align,
            fontSize: { xs: "1rem", md: "1.0625rem" },
          }}
        >
          {renderChildren(node.content)}
        </Typography>
      );
    case "heading": {
      const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;
      const variant = level === 1 ? "h2" : level === 2 ? "h3" : "h4";
      const fontSizeMap = {
        h2: { xs: "1.5rem", sm: "1.875rem", md: "2.25rem" },
        h3: { xs: "1.25rem", sm: "1.5rem", md: "1.75rem" },
        h4: { xs: "1.125rem", sm: "1.2rem", md: "1.375rem" },
      };
      return (
        <Typography
          key={key}
          variant={variant}
          sx={{
            mt: 3,
            mb: 1,
            textAlign: align,
            fontSize: fontSizeMap[variant],
            fontWeight: variant === "h2" ? 800 : 700,
          }}
        >
          {renderChildren(node.content)}
        </Typography>
      );
    }
    case "bulletList":
      return (
        <Box key={key} component="ul" sx={{ pl: 3, mb: 2 }}>
          {renderChildren(node.content)}
        </Box>
      );
    case "orderedList":
      return (
        <Box key={key} component="ol" sx={{ pl: 3, mb: 2 }}>
          {renderChildren(node.content)}
        </Box>
      );
    case "listItem":
      return (
        <Box key={key} component="li" sx={{ mb: 0.5, "& > p": { mb: 0.5 } }}>
          {renderChildren(node.content)}
        </Box>
      );
    case "blockquote":
      return (
        <Box
          key={key}
          component="blockquote"
          sx={{
            borderLeft: "4px solid",
            borderColor: "divider",
            pl: 2,
            my: 2,
            color: "text.secondary",
          }}
        >
          {renderChildren(node.content)}
        </Box>
      );
    case "codeBlock":
      return (
        <Box
          key={key}
          component="pre"
          sx={{
            p: 2,
            my: 2,
            borderRadius: 2,
            bgcolor: "action.hover",
            overflowX: "auto",
            fontFamily: "var(--font-mono)",
            fontSize: "0.9em",
          }}
        >
          <code>{(node.content ?? []).map((c) => c.text ?? "").join("")}</code>
        </Box>
      );
    case "horizontalRule":
      return <Divider key={key} sx={{ my: 3 }} />;
    case "hardBreak":
      return <br key={key} />;
    case "mathInline":
      return <MathView key={key} latex={str(node.attrs?.latex)} />;
    case "mathBlock":
      return <MathView key={key} latex={str(node.attrs?.latex)} display />;
    case "callout":
      return (
        <Callout key={key} type={str(node.attrs?.type, "info") as CalloutType}>
          {renderChildren(node.content)}
        </Callout>
      );
    case "contentImage": {
      const rot = num(node.attrs?.rotation);
      const alignRaw = str(node.attrs?.align, "center");
      const align: ImageAlign = (["left", "center", "right"] as const).includes(
        alignRaw as ImageAlign,
      )
        ? (alignRaw as ImageAlign)
        : "center";
      const widthNum = num(node.attrs?.width, 100);
      const widthPct = Math.min(Math.max(widthNum, 5), 100);
      return (
        <Box
          key={key}
          component="figure"
          sx={{
            ...imageFrameSx(align, widthNum),
            ...(align !== "center" && {
              float: { xs: "none", sm: align },
              width: { xs: "100%", sm: `${widthPct}%` },
              marginRight: { xs: 0, sm: align === "left" ? "24px" : 0 },
              marginLeft: { xs: 0, sm: align === "right" ? "24px" : 0 },
              marginTop: { xs: "16px", sm: "8px" },
              marginBottom: { xs: "16px", sm: "12px" },
            }),
            ...(align === "center" && {
              width: { xs: "100%", sm: `${widthPct}%` },
            }),
          }}
        >
          <ContentImage
            src={str(node.attrs?.src)}
            alt={str(node.attrs?.alt)}
            caption={str(node.attrs?.caption)}
            rotation={([0, 90, 180, 270].includes(rot) ? rot : 0) as 0 | 90 | 180 | 270}
            flipH={node.attrs?.flipH === true}
            flipV={node.attrs?.flipV === true}
          />
        </Box>
      );
    }
    case "videoEmbed":
      return (
        <VideoEmbed
          key={key}
          url={str(node.attrs?.url)}
          title={str(node.attrs?.title)}
          caption={str(node.attrs?.caption)}
        />
      );
    // Nhúng nội dung ngoài. PHẢI có case này: nhánh `default` bên dưới trả
    // <span> rỗng cho atom node, nên thiếu nó thì giáo viên preview vẫn thấy đủ
    // (đi qua NodeView của editor) còn HỌC SINH thấy trống — lớp bug D-213.
    case "externalEmbed":
      return (
        <ExternalEmbed
          key={key}
          url={str(node.attrs?.url)}
          title={str(node.attrs?.title)}
          caption={str(node.attrs?.caption)}
        />
      );
    case "table":
      return (
        <Box key={key} sx={{ overflowX: "auto", my: 2 }}>
          <Box
            component="table"
            sx={{
              borderCollapse: "collapse",
              width: "100%",
              "& td, & th": {
                border: "1px solid",
                borderColor: "divider",
                p: 1,
                textAlign: "left",
                fontSize: { xs: "0.875rem", sm: "0.9375rem", md: "1rem" },
              },
              "& th": { bgcolor: "action.hover", fontWeight: 700 },
            }}
          >
            <tbody>{renderChildren(node.content)}</tbody>
          </Box>
        </Box>
      );
    case "tableRow":
      return <tr key={key}>{renderChildren(node.content)}</tr>;
    case "tableHeader":
      return <th key={key}>{renderChildren(node.content)}</th>;
    case "tableCell":
      return <td key={key}>{renderChildren(node.content)}</td>;
    case "text":
      return renderText(node, key);
    default:
      return <span key={key}>{renderChildren(node.content)}</span>;
  }
}

/** Render a stored Tiptap document. Returns null for empty/invalid input. */
export function renderDoc(doc: unknown): ReactNode {
  if (!doc || typeof doc !== "object") return null;
  const d = doc as PMNode;
  if (d.type !== "doc" || !Array.isArray(d.content) || d.content.length === 0) return null;
  return <>{renderChildren(d.content)}</>;
}

/** True when the document has no renderable content. */
export function isEmptyDoc(doc: unknown): boolean {
  if (!doc || typeof doc !== "object") return true;
  const d = doc as PMNode;
  return d.type !== "doc" || !Array.isArray(d.content) || d.content.length === 0;
}
