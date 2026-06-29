"use client";

import { Box, Paper, Tooltip, Typography } from "@mui/material";
import { memo, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { renderLatexToHtml } from "../render/renderLatex";
import { MATH_STRUCTURES, type MathStructureCategoryKey, toPreviewLatex } from "./mathStructures";

// KaTeX render is synchronous and a little costly; the catalog is static, so
// cache each preview's HTML the first time it's rendered. Without this the
// toolbar re-renders ~13 icons on every focus and the gallery re-renders its
// items on every open — visible jank. (See user report: "giật lag khi load".)
const katexCache = new Map<string, string>();
function renderCached(latex: string): string {
  let html = katexCache.get(latex);
  if (html === undefined) {
    html = renderLatexToHtml(toPreviewLatex(latex));
    katexCache.set(latex, html);
  }
  return html;
}

/** A LaTeX snippet rendered (via cached KaTeX) as a small icon/preview. */
const KatexIcon = memo(function KatexIcon({ latex, size = 18 }: { latex: string; size?: number }) {
  return (
    <Box
      sx={{
        fontSize: size,
        lineHeight: 1,
        color: "inherit",
        "& .katex": { fontSize: "1em" },
      }}
      // KaTeX output is sanitized math markup (trust:false), not user HTML.
      dangerouslySetInnerHTML={{ __html: renderCached(latex) }}
    />
  );
});

// Columns per category for the expanded gallery. Wide structures (matrix,
// integrals) get fewer/wider cells; dense symbol grids get more.
const COLUMNS: Partial<Record<MathStructureCategoryKey, number>> = {
  fraction: 3,
  script: 4,
  radical: 4,
  integral: 3,
  largeOp: 3,
  bracket: 3,
  function: 4,
  accent: 6,
  limitLog: 3,
  matrix: 3,
};

/**
 * Word-style floating math toolbar. A row of structure categories (fraction,
 * radical, integral, matrix, …); clicking one expands a gallery of LaTeX
 * templates **inside the same panel**, below a divider — same UX as the image
 * toolbar's resize section (ImageNode), not a detached popup. The chosen
 * template is handed to `onInsert`, which the math NodeView pushes into the
 * focused MathLive field (`#?` → editable placeholder). Replaces MathLive's
 * on-screen virtual keyboard. See docs/editor-rich-content.md (Decision Log B1).
 *
 * All interactive elements `preventDefault` on mousedown so the underlying
 * `<math-field>` keeps focus while the user clicks the menu.
 */
export default function MathStructureToolbar({ onInsert }: { onInsert: (latex: string) => void }) {
  const { t } = useTranslation();
  const [openKey, setOpenKey] = useState<MathStructureCategoryKey | null>(null);

  const current = MATH_STRUCTURES.find((c) => c.key === openKey) ?? null;
  const cols = (current && COLUMNS[current.key]) ?? 4;

  return (
    <Paper
      elevation={8}
      contentEditable={false}
      onMouseDown={(e) => e.preventDefault()}
      sx={{
        display: "flex",
        flexDirection: "column",
        width: "max-content",
        maxWidth: "min(640px, 92vw)",
        borderRadius: 2,
        border: 1,
        borderColor: "divider",
        boxShadow: 6,
        overflow: "hidden",
      }}
    >
      {/* Category row */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 1,
          height: 72,
          overflowX: "auto",
        }}
      >
        {MATH_STRUCTURES.map((cat) => {
          const active = openKey === cat.key;
          return (
            <Tooltip
              key={cat.key}
              title={t(`editor.mathStructures.${cat.key}`)}
              arrow
              disableInteractive
            >
              <Box
                role="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setOpenKey(active ? null : cat.key)}
                sx={{
                  flex: "0 0 auto",
                  minWidth: 50,
                  height: 60,
                  px: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 1.5,
                  cursor: "pointer",
                  transition: "background-color 120ms",
                  bgcolor: active ? "primary.light" : "transparent",
                  color: active ? "primary.contrastText" : "text.primary",
                  "&:hover": { bgcolor: active ? "primary.light" : "action.hover" },
                }}
              >
                <KatexIcon latex={cat.repr} size={20} />
              </Box>
            </Tooltip>
          );
        })}
      </Box>

      {/* Expanded gallery — inline, full width, divided from the row above */}
      {current ? (
        <Box sx={{ borderTop: 1, borderColor: "divider", px: 1.5, pt: 1, pb: 1.5 }}>
          <Typography
            variant="caption"
            sx={{
              display: "block",
              px: 0.25,
              mb: 1,
              fontWeight: 700,
              letterSpacing: 0.3,
              textTransform: "uppercase",
              color: "text.secondary",
            }}
          >
            {t(`editor.mathStructures.${current.key}`)}
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gap: 0.75,
              maxHeight: 264,
              overflowY: "auto",
            }}
          >
             {current.items.map((it, i) => (
                <Box
                  key={`${current.key}-${i}`}
                  role="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onInsert(it.latex);
                    setOpenKey(null);
                  }}
                  sx={{
                    minWidth: 0,
                    minHeight: 52,
                    py: 1,
                    px: 0.75,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 1,
                    cursor: "pointer",
                    border: 1,
                    borderColor: "divider",
                    bgcolor: "background.default",
                    transition: "background-color 120ms, border-color 120ms",
                    "&:hover": { bgcolor: "action.hover", borderColor: "primary.main" },
                  }}
                >
                  <KatexIcon latex={it.latex} size={cols >= 6 ? 16 : 18} />
                </Box>
            ))}
          </Box>
        </Box>
      ) : null}
    </Paper>
  );
}
