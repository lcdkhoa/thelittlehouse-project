import { Box, Stack, Typography } from "@mui/material";
import { GROUP_ICONS } from "./groupIcons";
import type { HelpGroup } from "@/configs/help-guide";
import type { Translator } from "@/i18n";

interface HelpSidebarNavProps {
  groups: HelpGroup[];
  t: Translator;
}

/**
 * Plain anchor links — no scrollspy/active-highlight in v1 (deferred, see
 * design spec §6 "Out of scope"). Hidden below `md`; `HelpMobileNav` covers
 * small screens instead.
 */
export default function HelpSidebarNav({ groups, t }: HelpSidebarNavProps) {
  return (
    <Box
      component="nav"
      aria-label={t("help.title")}
      sx={{
        display: { xs: "none", md: "block" },
        width: 272,
        flexShrink: 0,
        position: "sticky",
        top: 88,
        alignSelf: "flex-start",
        maxHeight: "calc(100vh - 88px)",
        overflowY: "auto",
      }}
    >
      <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0, gap: 0.25 }}>
        {groups.map((group) => {
          const Icon = GROUP_ICONS[group.id];
          return (
            <Box component="li" key={group.id}>
              <Stack
                component="a"
                href={`#${group.id}`}
                direction="row"
                sx={{
                  alignItems: "center",
                  gap: 1.25,
                  px: 1.5,
                  py: 1.125,
                  borderRadius: 1.5,
                  textDecoration: "none",
                  color: "text.primary",
                  fontSize: 13.5,
                  fontWeight: 600,
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                {Icon ? <Icon sx={{ fontSize: 18, opacity: 0.75 }} /> : null}
                <Typography component="span" sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                  {t(group.titleKey)}
                </Typography>
              </Stack>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
