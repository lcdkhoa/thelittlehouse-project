"use client";

import NextImage from "next/image";
import { useState } from "react";
import { Box, ButtonBase, Modal, Stack } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

interface HelpImageProps {
  /** Path under /images/help, without the extension — e.g. "quiz/question-type-picker". */
  src: string;
  alt: string;
}

/** The three muted dots of the window frame's title bar. */
function WindowDots() {
  return (
    <Stack direction="row" sx={{ gap: 0.625, px: 1.5, py: 1 }}>
      {[0, 1, 2].map((dot) => (
        <Box key={dot} sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: "divider" }} />
      ))}
    </Stack>
  );
}

/**
 * A help screenshot in an app-window frame — the visual signature of the guide.
 * It tells the reader, without a word of copy, "this is the screen you are about
 * to see". Clicking enlarges it, because UI text in a screenshot is small.
 */
export default function HelpImage({ src, alt }: HelpImageProps) {
  const { t } = useTranslation();
  const [isZoomed, setIsZoomed] = useState(false);
  const source = `/images/help/${src}.png`;

  return (
    <>
      <ButtonBase
        onClick={() => setIsZoomed(true)}
        aria-label={t("help.image.zoom")}
        sx={{
          display: "block",
          width: "100%",
          my: 2,
          borderRadius: 2.5,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          overflow: "hidden",
          textAlign: "left",
          transition: (theme) => theme.transitions.create("border-color"),
          "&:hover": { borderColor: "primary.main" },
        }}
      >
        <Box sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
          <WindowDots />
        </Box>
        <Box sx={{ position: "relative", width: "100%", aspectRatio: "16 / 9" }}>
          <NextImage
            src={source}
            alt={alt}
            fill
            sizes="(max-width: 900px) 100vw, 1040px"
            style={{ objectFit: "cover" }}
          />
        </Box>
      </ButtonBase>

      <Modal
        open={isZoomed}
        onClose={() => setIsZoomed(false)}
        aria-label={t("help.image.preview")}
        aria-modal={true}
        role="dialog"
      >
        <Box
          onClick={() => setIsZoomed(false)}
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            p: { xs: 2, md: 6 },
          }}
        >
          <Box sx={{ position: "relative", width: "100%", maxWidth: 1400, aspectRatio: "16 / 9" }}>
            <NextImage src={source} alt={alt} fill sizes="100vw" style={{ objectFit: "contain" }} />
          </Box>
        </Box>
      </Modal>
    </>
  );
}
