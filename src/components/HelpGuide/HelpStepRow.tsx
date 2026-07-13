import { Box, Typography } from "@mui/material";
import ImageOutlined from "@mui/icons-material/ImageOutlined";
import type { HelpStep } from "@/configs/help-guide";
import type { Translator } from "@/i18n";

interface HelpStepRowProps {
  step: HelpStep;
  /** 0-based position within the topic's step list. */
  index: number;
  t: Translator;
}

export default function HelpStepRow({ step, index, t }: HelpStepRowProps) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "26px 1fr", md: "30px 1fr 168px" },
        gap: 2,
        alignItems: "start",
        py: 2,
        borderTop: index === 0 ? "none" : "1px solid",
        borderColor: "divider",
      }}
    >
      <Box
        sx={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          bgcolor: "primary.main",
          color: "primary.contrastText",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-display)",
          fontWeight: 800,
          fontSize: 12.5,
        }}
      >
        {index + 1}
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}>{t(step.titleKey)}</Typography>
        <Typography sx={{ fontSize: 13.5, color: "text.secondary" }}>{t(step.bodyKey)}</Typography>
      </Box>
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          width: 168,
          height: 106,
          borderRadius: 1.5,
          border: "1.5px dashed",
          borderColor: "divider",
          bgcolor: "background.default",
          alignItems: "center",
          justifyContent: "center",
          color: "text.disabled",
        }}
      >
        <ImageOutlined sx={{ fontSize: 22 }} />
      </Box>
    </Box>
  );
}
