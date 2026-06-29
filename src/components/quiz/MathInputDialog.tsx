"use client";

import {
  Box,
  Button,
  FormControl,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import ModernDialog from "@/components/ModernDialog";
import MathStructureToolbar from "../BlockEditor/richText/MathStructureToolbar";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import type { MathfieldElement } from "mathlive";

// Configured once across all math-fields (idempotent).
let mathliveConfigured = false;

interface MathInputDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (latex: string, isBlock: boolean) => void;
  initialLatex?: string;
  initialIsBlock?: boolean;
}

export default function MathInputDialog({
  open,
  onClose,
  onConfirm,
  initialLatex = "",
  initialIsBlock = false,
}: MathInputDialogProps) {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<MathfieldElement | null>(null);

  const [latex, setLatex] = useState(initialLatex);
  const [isBlock, setIsBlock] = useState(initialIsBlock);

  // Load mathlive dynamically on the client side
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    void (async () => {
      try {
        const { MathfieldElement } = await import("mathlive");
        if (!mathliveConfigured) {
          MathfieldElement.fontsDirectory = "/mathlive-fonts";
          MathfieldElement.soundsDirectory = null;
          mathliveConfigured = true;
        }

        if (cancelled) return;

        // Allow some time for container to mount
        setTimeout(() => {
          if (cancelled || !hostRef.current || fieldRef.current) return;

          const mf = new MathfieldElement();
          mf.value = latex;
          mf.style.fontSize = "1.25rem";
          mf.style.width = "100%";
          mf.style.minHeight = "48px";
          mf.style.padding = "8px";
          mf.style.border = "none";
          mf.style.outline = "none";
          mf.style.background = "transparent";

          // Disable virtual keyboard policy to use our own structures toolbar
          mf.mathVirtualKeyboardPolicy = "manual";

          mf.addEventListener("input", () => {
            if (fieldRef.current) {
              setLatex(fieldRef.current.value);
            }
          });

          hostRef.current.appendChild(mf);
          fieldRef.current = mf;

          // Focus the editor automatically
          setTimeout(() => {
            mf.focus();
          }, 100);
        }, 50);
      } catch (err) {
        console.error("Failed to load mathlive:", err);
      }
    })();

    return () => {
      cancelled = true;
      if (fieldRef.current) {
        fieldRef.current.remove();
        fieldRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Handle template selection from the toolbar
  const handleInsertStructure = useCallback((structureLatex: string) => {
    const mf = fieldRef.current;
    if (!mf) return;
    mf.focus();
    mf.insert(structureLatex, { selectionMode: "placeholder", focus: true });
  }, []);

  const handleConfirm = () => {
    onConfirm(latex, isBlock);
    onClose();
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      title={t("teach.quiz.mathDialog.title")}
      maxWidth="md"
      footer={
        <Stack direction="row" spacing={1.5}>
          <Button onClick={onClose} variant="outlined">
            {t("teach.quiz.mathDialog.cancel")}
          </Button>
          <Button onClick={handleConfirm} variant="contained" color="primary">
            {t("teach.quiz.mathDialog.insert")}
          </Button>
        </Stack>
      }
    >
      <Stack spacing={2.5}>
        {/* Math Structures Toolbar */}
        <Box sx={{ width: "100%" }}>
          <Typography variant="body2" sx={{ mb: 1, fontWeight: 500, color: "text.primary" }}>
            {t("teach.quiz.mathDialog.selectStructure")}
          </Typography>
          <MathStructureToolbar onInsert={handleInsertStructure} />
        </Box>

        {/* Editor Container */}
        <Box sx={{ width: "100%" }}>
          <Typography variant="body2" sx={{ mb: 1, fontWeight: 500, color: "text.primary" }}>
            {t("teach.quiz.mathDialog.previewLabel")}
          </Typography>
          <Box
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              bgcolor: "background.paper",
              p: 0.5,
              minHeight: 64,
              display: "flex",
              alignItems: "center",
              boxShadow: "inset 0 1px 2px rgba(0,0,0,0.05)",
              "&:focus-within": {
                borderColor: "primary.main",
                boxShadow: (theme) => `0 0 0 2px ${theme.palette.primary.light}25`,
              },
            }}
          >
            <Box ref={hostRef} sx={{ width: "100%" }} />
          </Box>
        </Box>

        {/* Mode Selector */}
        <FormControl>
          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 0.75 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {t("teach.quiz.mathDialog.formatLabel")}
            </Typography>
            <ModernHelpTooltip
              title={t("teach.quiz.mathDialog.formatHint")}
              variant="info"
              bare
              ariaLabel={t("teach.quiz.mathDialog.formatHelpAria")}
            />
          </Stack>
          <RadioGroup
            row
            value={isBlock ? "block" : "inline"}
            onChange={(e) => setIsBlock(e.target.value === "block")}
          >
            <FormControlLabel
              value="inline"
              control={<Radio size="small" />}
              label={
                <Typography variant="body2">
                  {t("teach.quiz.mathDialog.inline")} ({t("teach.quiz.mathDialog.exampleLabel")}{" "}
                  <code>$E=mc^2$</code>)
                </Typography>
              }
            />
            <FormControlLabel
              value="block"
              control={<Radio size="small" />}
              label={
                <Typography variant="body2">
                  {t("teach.quiz.mathDialog.block")} ({t("teach.quiz.mathDialog.exampleLabel")}{" "}
                  <code>$$E=mc^2$$</code>)
                </Typography>
              }
            />
          </RadioGroup>
        </FormControl>

        {/* Latex Preview for Developer / Advanced User */}
        {latex.trim() && (
          <Box sx={{ bgcolor: "action.hover", p: 1.5, borderRadius: 1.5 }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
              {t("teach.quiz.mathDialog.rawLatex")}
            </Typography>
            <Typography
              variant="body2"
              component="code"
              sx={{
                fontFamily: "monospace",
                wordBreak: "break-all",
                color: "primary.main",
                fontWeight: 600,
              }}
            >
              {isBlock ? `$$${latex}$$` : `$${latex}$`}
            </Typography>
          </Box>
        )}
      </Stack>
    </ModernDialog>
  );
}
