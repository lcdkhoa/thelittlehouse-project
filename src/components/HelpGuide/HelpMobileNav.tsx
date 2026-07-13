import { Box, Chip } from "@mui/material";
import type { HelpGroup } from "@/configs/help-guide";
import type { Translator } from "@/i18n";

interface HelpMobileNavProps {
  groups: HelpGroup[];
  t: Translator;
}

export default function HelpMobileNav({ groups, t }: HelpMobileNavProps) {
  return (
    <Box
      sx={{
        display: { xs: "flex", md: "none" },
        gap: 1,
        overflowX: "auto",
        pb: 2,
        mb: 3,
        "&::-webkit-scrollbar": { display: "none" },
      }}
    >
      {groups.map((group) => (
        <Chip
          key={group.id}
          component="a"
          href={`#${group.id}`}
          clickable
          label={t(group.titleKey)}
          sx={{ flexShrink: 0, bgcolor: "background.paper", border: "1px solid", borderColor: "divider" }}
        />
      ))}
    </Box>
  );
}
