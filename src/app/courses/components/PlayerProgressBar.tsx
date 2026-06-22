import { Box, LinearProgress, Typography } from "@mui/material";
import { getT } from "@/i18n/server";

/** Top progress bar — "X / N learning items" with a filled track (Coursera-style). */
export default async function PlayerProgressBar({
  completed,
  total,
  title,
}: {
  completed: number;
  total: number;
  title: string;
}) {
  const t = await getT();
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        px: { xs: 2, md: 3 },
        py: 1.5,
        borderBottom: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <Typography variant="caption" sx={{ whiteSpace: "nowrap", color: "text.secondary" }}>
        {t("courses.player.progressCount", { completed, total })}
      </Typography>
      <LinearProgress
        variant="determinate"
        value={pct}
        sx={{ flex: 1, height: 8, borderRadius: 999, maxWidth: 360 }}
      />
      <Typography
        variant="caption"
        sx={{
          display: { xs: "none", sm: "block" },
          ml: "auto",
          color: "text.secondary",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          maxWidth: 320,
        }}
      >
        {title}
      </Typography>
    </Box>
  );
}
