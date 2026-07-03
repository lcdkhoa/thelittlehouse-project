"use client";

import { IosShareOutlined } from "@mui/icons-material";
import { IconButton, Tooltip, type SxProps, type Theme } from "@mui/material";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * ModernShareButton — the shared "share this page/lesson" control. Uses the
 * native share sheet when available (mobile), otherwise copies the URL to the
 * clipboard with a confirmation toast. Sharing only ever hands out a URL —
 * access stays server-enforced (visibility, enrollment, module locks) when the
 * recipient opens it; `privateNotice` additionally reminds the sharer that a
 * private course needs an invite/enrollment to be viewable.
 */
export default function ModernShareButton({
  title,
  url,
  privateNotice = false,
  size = "small",
  sx,
}: {
  /** Share-sheet title (e.g. the course title). */
  title?: string;
  /** URL to share; defaults to the current page (incl. ?lesson=…). */
  url?: string;
  /** Remind the sharer that recipients need access (private courses). */
  privateNotice?: boolean;
  size?: "small" | "medium";
  sx?: SxProps<Theme>;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();

  const share = async () => {
    const shareUrl = url ?? window.location.href;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title, url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        snackbar.success(t("common.linkCopied"));
      }
      if (privateNotice) snackbar.info(t("common.sharePrivateNotice"));
    } catch {
      // Share sheet dismissed / clipboard denied — nothing to report.
    }
  };

  return (
    <Tooltip title={t("common.share")}>
      <IconButton size={size} aria-label={t("common.share")} onClick={() => void share()} sx={sx}>
        <IosShareOutlined sx={{ fontSize: size === "small" ? 18 : 22 }} />
      </IconButton>
    </Tooltip>
  );
}
