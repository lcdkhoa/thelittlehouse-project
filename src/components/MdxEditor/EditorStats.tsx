"use client";

import { memo, useDeferredValue, useMemo, type ReactNode } from "react";
import { Box } from "@mui/material";
import NotesRoundedIcon from "@mui/icons-material/NotesRounded";
import TextFieldsRoundedIcon from "@mui/icons-material/TextFieldsRounded";
import ScheduleRoundedIcon from "@mui/icons-material/ScheduleRounded";
import { edt } from "./utils/editorTokens";
import { useContentStore } from "./contentStoreContext";
import { useContentSnapshot } from "./hooks/useContent";
import { calculateReadTime } from "./utils/readingTime";

// ─── Stat pill ────────────────────────────────────────────────────────────────
export function StatPill({ icon, value }: { icon: ReactNode; value: string }) {
  return (
    <Box
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.5,
        px: 1,
        py: 0.4,
        borderRadius: "8px",
        background: (theme) => edt(theme).surface.raised,
        color: "text.secondary",
        fontSize: "0.7rem",
        fontWeight: 600,
        lineHeight: 1,
        "& svg": { fontSize: 14, opacity: 0.8 },
      }}
    >
      {icon}
      {value}
    </Box>
  );
}

/**
 * EditorStats — live word/char counter + auto read-time pill.
 *
 * This is the ONLY component that re-renders on the keystroke path: it subscribes
 * to the content store directly (so MDXEditor stays still while typing) and is a
 * tiny leaf. The snapshot is deferred internally so the count computation never
 * competes with the cursor. Read time is derived from the content here — there is
 * no manual input anymore.
 */
function EditorStats() {
  const store = useContentStore();
  const content = useContentSnapshot(store);
  const deferred = useDeferredValue(content);

  const { wordCount, charCount, readTime } = useMemo(
    () => ({
      wordCount: deferred.trim().split(/\s+/).filter(Boolean).length,
      charCount: deferred.length,
      readTime: calculateReadTime(deferred),
    }),
    [deferred],
  );

  return (
    <Box sx={{ display: { xs: "none", md: "flex" }, alignItems: "center", gap: 0.75 }}>
      <StatPill icon={<NotesRoundedIcon />} value={`${wordCount} từ`} />
      <StatPill icon={<TextFieldsRoundedIcon />} value={`${charCount} ký tự`} />
      <StatPill icon={<ScheduleRoundedIcon />} value={`${readTime}′ đọc`} />
    </Box>
  );
}

export default memo(EditorStats);
