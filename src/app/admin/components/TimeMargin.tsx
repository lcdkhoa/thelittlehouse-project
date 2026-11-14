"use client";

import { Box, type SxProps, type Theme } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatLastActive } from "@/lib/device-display";

/**
 * Styles for the first (time) column cell — the red margin rule is drawn by the
 * cell itself, so pages spread this onto the first cell of every row.
 */
export const timeMarginCellSx: SxProps<Theme> = {
  borderRight: "2px solid",
  borderColor: "error.light",
  textAlign: "right",
  width: 120,
  whiteSpace: "nowrap",
};

const timeMarginTextSx: SxProps<Theme> = {
  display: "block",
  textAlign: "right",
  fontSize: "var(--lh-text-xs)",
  color: "text.secondary",
  whiteSpace: "nowrap",
};

export default function TimeMargin({ at }: { at: string | Date | null }) {
  const { locale } = useTranslation();
  const [text, setText] = useState("");

  useEffect(() => {
    if (at === null) {
      setText("");
      return;
    }
    const date = at instanceof Date ? at : new Date(at);
    if (Number.isNaN(date.getTime())) {
      setText("");
      return;
    }
    setText(formatLastActive(date, new Date(), locale === "vi" ? "vi" : "en"));
  }, [at, locale]);

  return (
    <Box component="span" sx={timeMarginTextSx}>
      {at === null ? "—" : text}
    </Box>
  );
}
