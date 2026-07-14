"use client";

import { useEffect, useState } from "react";
import { Fab } from "@mui/material";
import ArrowUpwardOutlined from "@mui/icons-material/ArrowUpwardOutlined";
import { useTranslation } from "@/contexts/LocaleContext";

const SHOW_AFTER = 600;

/** Guide pages are long — this brings the reader back to the top of one. */
export default function HelpScrollTop() {
  const { t } = useTranslation();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsVisible(window.scrollY > SHOW_AFTER);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!isVisible) return null;

  return (
    <Fab
      size="small"
      color="primary"
      aria-label={t("help.scrollTop")}
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      sx={{ position: "fixed", right: 24, bottom: 24, zIndex: (theme) => theme.zIndex.speedDial }}
    >
      <ArrowUpwardOutlined fontSize="small" />
    </Fab>
  );
}
