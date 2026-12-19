"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import {
  Box,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Slider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

export interface Anchor {
  field: "studentName" | "completionDate" | "courseTitle" | "credentialId" | "qr";
  x: number;
  y: number;
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
  font: "serif" | "sans" | "script";
}

const FIELDS: Anchor["field"][] = [
  "studentName",
  "completionDate",
  "courseTitle",
  "credentialId",
  "qr",
];

function defaultAnchor(field: Anchor["field"]): Anchor {
  return {
    field,
    x: 0.5,
    y: 0.5,
    fontSize: field === "qr" ? 0.12 : 0.05,
    color: "#222222",
    align: "center",
    font: field === "studentName" ? "script" : "sans",
  };
}

export default function CertAnchorEditor({
  courseId,
  uploadKey,
  uploadType,
  anchors,
  onChange,
}: {
  courseId: string;
  uploadKey: string;
  uploadType: "image" | "pdf";
  anchors: Anchor[];
  onChange: (a: Anchor[]) => void;
}) {
  const { t } = useTranslation();
  const [bgUrl, setBgUrl] = useState<string | null>(null);
  const [selected, setSelected] = useState<Anchor["field"] | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragging = useRef<Anchor["field"] | null>(null);

  // Fetch a presigned URL for the uploaded template.
  useEffect(() => {
    let active = true;
    fetch(`/api/courses/${courseId}/certificate/template-url?key=${encodeURIComponent(uploadKey)}`)
      .then((r) => r.json())
      .then((j) => {
        if (active && j.data?.url) setBgUrl(j.data.url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [courseId, uploadKey]);

  // For PDF templates, render page 1 onto the canvas at the container's width.
  useEffect(() => {
    if (uploadType !== "pdf" || !bgUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const doc = await pdfjsLib.getDocument({ url: bgUrl }).promise;
        const page = await doc.getPage(1);
        const targetWidth = boxRef.current?.clientWidth ?? 640;
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: targetWidth / base.width });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      } catch {
        // best-effort; the editor still works with anchors over a blank area
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uploadType, bgUrl]);

  const byField = useMemo(() => new Map(anchors.map((a) => [a.field, a])), [anchors]);

  const setAnchor = useCallback(
    (field: Anchor["field"], patch: Partial<Anchor>) => {
      onChange(anchors.map((a) => (a.field === field ? { ...a, ...patch } : a)));
    },
    [anchors, onChange],
  );

  const toggleField = (field: Anchor["field"], on: boolean) => {
    if (on) onChange([...anchors, defaultAnchor(field)]);
    else {
      onChange(anchors.filter((a) => a.field !== field));
      if (selected === field) setSelected(null);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    setAnchor(dragging.current, { x, y });
  };

  const sel = selected ? byField.get(selected) : undefined;

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        {t("certs.anchorHint")}
      </Typography>

      {/* Field toggles */}
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5 }}>
        {FIELDS.map((f) => (
          <FormControlLabel
            key={f}
            control={
              <Checkbox
                size="small"
                checked={byField.has(f)}
                onChange={(e) => toggleField(f, e.target.checked)}
              />
            }
            label={<Typography variant="caption">{t(`certs.field.${f}`)}</Typography>}
          />
        ))}
      </Stack>

      {/* Canvas + draggable anchors */}
      <Box
        ref={boxRef}
        onPointerMove={onPointerMove}
        onPointerUp={() => (dragging.current = null)}
        onPointerLeave={() => (dragging.current = null)}
        sx={{
          position: "relative",
          width: "100%",
          maxWidth: 640,
          mx: "auto",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: "var(--lh-radius-xs)",
          overflow: "hidden",
          bgcolor: "action.hover",
          userSelect: "none",
          touchAction: "none",
        }}
      >
        {uploadType === "pdf" ? (
          <canvas ref={canvasRef} style={{ display: "block", width: "100%", height: "auto" }} />
        ) : bgUrl ? (
          <Box
            component="img"
            src={bgUrl}
            alt={t("certs.uploadTemplate")}
            sx={{ display: "block", width: "100%", height: "auto" }}
          />
        ) : (
          <Box sx={{ pt: "70%" }} />
        )}

        {anchors.map((a) => (
          <Box
            key={a.field}
            onPointerDown={(e) => {
              (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
              dragging.current = a.field;
              setSelected(a.field);
            }}
            sx={{
              position: "absolute",
              left: `${a.x * 100}%`,
              top: `${a.y * 100}%`,
              transform: "translate(-50%, -50%)",
              px: 0.75,
              py: 0.25,
              cursor: "grab",
              "&:active": { cursor: "grabbing" },
              bgcolor: selected === a.field ? "primary.main" : "rgba(0,0,0,0.65)",
              color: selected === a.field ? "primary.contrastText" : "common.white",
              borderRadius: "var(--lh-radius-xs)",
              fontSize: "var(--lh-text-2xs)",
              fontWeight: 600,
              whiteSpace: "nowrap",
              boxShadow: 2,
            }}
          >
            {t(`certs.field.${a.field}`)}
          </Box>
        ))}
      </Box>

      {/* Selected anchor properties */}
      {sel && selected && (
        <Stack
          spacing={1.5}
          sx={{
            p: 2,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--lh-radius-xs)",
          }}
        >
          <Typography variant="subtitle2">{t(`certs.field.${selected}`)}</Typography>
          <Box>
            <Typography variant="caption" color="text.secondary">
              {t("certs.fontSize")}
            </Typography>
            <Slider
              aria-label={t("certs.fontSize")}
              size="small"
              min={0.02}
              max={0.25}
              step={0.005}
              value={sel.fontSize}
              onChange={(_, v) => setAnchor(selected, { fontSize: v as number })}
            />
          </Box>
          {selected !== "qr" && (
            <Stack direction="row" spacing={2}>
              <TextField
                select
                size="small"
                label={t("certs.align")}
                value={sel.align}
                onChange={(e) => setAnchor(selected, { align: e.target.value as Anchor["align"] })}
                sx={{ minWidth: 120 }}
              >
                <MenuItem value="left">{t("certs.alignOpt.left")}</MenuItem>
                <MenuItem value="center">{t("certs.alignOpt.center")}</MenuItem>
                <MenuItem value="right">{t("certs.alignOpt.right")}</MenuItem>
              </TextField>
              <TextField
                select
                size="small"
                label={t("certs.font")}
                value={sel.font}
                onChange={(e) => setAnchor(selected, { font: e.target.value as Anchor["font"] })}
                sx={{ minWidth: 120 }}
              >
                <MenuItem value="sans">{t("certs.fontOpt.sans")}</MenuItem>
                <MenuItem value="serif">{t("certs.fontOpt.serif")}</MenuItem>
                <MenuItem value="script">{t("certs.fontOpt.script")}</MenuItem>
              </TextField>
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  {t("certs.accentColor")}
                </Typography>
                <input
                  type="color"
                  aria-label={t("certs.accentColor")}
                  value={sel.color}
                  onChange={(e) => setAnchor(selected, { color: e.target.value })}
                  style={{
                    width: 48,
                    height: 32,
                    border: "none",
                    background: "none",
                    cursor: "pointer",
                  }}
                />
              </Box>
            </Stack>
          )}
        </Stack>
      )}
    </Stack>
  );
}
