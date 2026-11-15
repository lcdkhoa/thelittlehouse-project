"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Box, Button, Typography, useMediaQuery, useTheme } from "@mui/material";
import { PencilIcon, TrashIcon, UndoIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useLocale } from "@/contexts/LocaleContext";

export interface LessonConfigSection {
  id: string;
  label: string;
  icon: ReactNode;
  content: ReactNode;
  changed: boolean;
  hidden?: boolean;
}

export interface LessonConfigDialogProps {
  open: boolean;
  title: string;
  subtitle?: ReactNode;
  sections: LessonConfigSection[];
  onClose: () => void;
  onSave: () => void;
  onDiscard: () => void;
  onDelete: () => void;
  dirty: boolean;
  saving: boolean;
  error?: string | null;
  errorTick?: number;
  onClearError?: () => void;
}

export default function LessonConfigDialog({
  open,
  title,
  subtitle,
  sections,
  onClose,
  onSave,
  onDiscard,
  onDelete,
  dirty,
  saving,
  error,
  errorTick,
  onClearError,
}: LessonConfigDialogProps) {
  const { t } = useLocale();
  const theme = useTheme();
  const isSmUp = useMediaQuery(theme.breakpoints.up("sm"));
  const errorBannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) {
      errorBannerRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [error, errorTick]);
  const visibleSections = useMemo(() => sections.filter((s) => !s.hidden), [sections]);
  const [activeId, setActiveId] = useState<string>(() => visibleSections[0]?.id ?? "");
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!open) {
      setConfirmingDiscard(false);
      return;
    }
    const firstId = visibleSections[0]?.id ?? "";
    setActiveId(firstId);
    const timer = setTimeout(() => {
      const firstInput = bodyRef.current?.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])',
      );
      firstInput?.focus();
    }, 0);
    return () => clearTimeout(timer);
    // Chỉ focus ô đầu khi mới mở dialog, không chạy lại mỗi lần section re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleRequestClose = useCallback(() => {
    if (dirty) {
      setConfirmingDiscard(true);
      return;
    }
    onClose();
  }, [dirty, onClose]);

  const handleDiscardAndClose = useCallback(() => {
    setConfirmingDiscard(false);
    onDiscard();
    onClose();
  }, [onClose, onDiscard]);

  const handleSelectSection = useCallback((id: string) => {
    setActiveId(id);
    const el = sectionRefs.current[id];
    const body = bodyRef.current;
    if (el && body) {
      if (typeof body.scrollTo === "function") {
        body.scrollTo({ top: el.offsetTop, behavior: "smooth" });
      } else {
        body.scrollTop = el.offsetTop;
      }
    }
  }, []);

  const handleScroll = useCallback(() => {
    const body = bodyRef.current;
    if (!body || visibleSections.length === 0) return;

    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) {
      const last = visibleSections[visibleSections.length - 1];
      if (last) setActiveId(last.id);
      return;
    }

    let current = visibleSections[0].id;
    for (const sec of visibleSections) {
      const el = sectionRefs.current[sec.id];
      if (el && el.offsetTop <= body.scrollTop + 24) {
        current = sec.id;
      }
    }
    setActiveId(current);
  }, [visibleSections]);

  const headerTitle = (
    <Box>
      <Typography variant="subtitle1" component="span" sx={{ fontWeight: 700, display: "block" }}>
        {title}
      </Typography>
      {subtitle && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
          {subtitle}
        </Typography>
      )}
    </Box>
  );

  const footer = confirmingDiscard ? (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 1.5,
        width: "100%",
        px: 1.5,
        py: 1,
        borderRadius: "var(--lh-radius-sm)",
        bgcolor: "warning.light",
      }}
    >
      <Typography variant="body2" sx={{ fontWeight: 600, color: "warning.dark" }}>
        {t("teach.lesson.configUnsaved")}
      </Typography>
      <Box sx={{ display: "flex", gap: 1 }}>
        <Button
          size="small"
          variant="outlined"
          startIcon={<PencilIcon size={16} />}
          onClick={() => setConfirmingDiscard(false)}
        >
          {t("teach.lesson.continueEditing")}
        </Button>
        <Button
          size="small"
          variant="contained"
          color="warning"
          startIcon={<UndoIcon size={16} />}
          onClick={handleDiscardAndClose}
        >
          {t("teach.lesson.discardChanges")}
        </Button>
      </Box>
    </Box>
  ) : (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
        gap: 1.5,
      }}
    >
      <Button color="error" size="small" startIcon={<TrashIcon size={16} />} onClick={onDelete}>
        {t("teach.lesson.deleteButton")}
      </Button>
      <Box sx={{ display: "flex", gap: 1 }}>
        <Button variant="outlined" onClick={handleRequestClose}>
          {t("common.cancel")}
        </Button>
        <Button variant="contained" onClick={onSave} loading={saving}>
          {t("teach.lesson.saveMeta")}
        </Button>
      </Box>
    </Box>
  );

  return (
    <ModernDialog
      open={open}
      onClose={handleRequestClose}
      title={headerTitle}
      footer={footer}
      showClose
      width={780}
      height={640}
      fullScreenBelow="sm"
      contentSx={{
        p: 0,
        display: "flex",
        flexDirection: { xs: "column", sm: "row" },
        overflow: "hidden",
      }}
    >
      <Box
        role="tablist"
        aria-orientation={isSmUp ? "vertical" : "horizontal"}
        sx={{
          width: { xs: "100%", sm: 196 },
          flexShrink: 0,
          bgcolor: "background.default",
          borderRight: { xs: "none", sm: "1px solid" },
          borderBottom: { xs: "1px solid", sm: "none" },
          borderColor: "divider",
          p: 1.25,
          display: "flex",
          flexDirection: { xs: "row", sm: "column" },
          gap: 0.5,
          overflowX: { xs: "auto", sm: "visible" },
        }}
      >
        {visibleSections.map((sec) => {
          const active = sec.id === activeId;
          return (
            <Box
              key={sec.id}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              onClick={() => handleSelectSection(sec.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleSelectSection(sec.id);
                }
              }}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                px: 1.25,
                py: 1,
                borderRadius: "var(--lh-radius-sm)",
                cursor: "pointer",
                whiteSpace: { xs: "nowrap", sm: "normal" },
                bgcolor: active ? "background.paper" : "transparent",
                border: "1px solid",
                borderColor: active ? "divider" : "transparent",
                color: active ? "primary.dark" : "text.secondary",
                fontWeight: active ? 600 : 500,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", flexShrink: 0 }}>{sec.icon}</Box>
              <Typography variant="body2" sx={{ flex: 1, minWidth: 0, fontWeight: "inherit" }}>
                {sec.label}
              </Typography>
              {sec.changed && (
                <Box
                  data-testid={`section-changed-dot-${sec.id}`}
                  sx={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    bgcolor: "warning.main",
                    flexShrink: 0,
                  }}
                />
              )}
            </Box>
          );
        })}
      </Box>

      <Box
        ref={bodyRef}
        data-testid="lesson-config-body"
        onScroll={handleScroll}
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          px: { xs: 2, sm: 3 },
          py: 2.5,
          display: "flex",
          flexDirection: "column",
          gap: 3,
        }}
      >
        {error && (
          <Box ref={errorBannerRef}>
            <ModernAlert severity="error" onClose={onClearError}>
              {error}
            </ModernAlert>
          </Box>
        )}
        {visibleSections.map((sec) => (
          <Box
            key={sec.id}
            ref={(el: HTMLDivElement | null) => {
              sectionRefs.current[sec.id] = el;
            }}
            data-section-id={sec.id}
            sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}
          >
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {sec.label}
            </Typography>
            {sec.content}
          </Box>
        ))}
      </Box>
    </ModernDialog>
  );
}
