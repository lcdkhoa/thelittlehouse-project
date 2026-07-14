import { Box } from "@mui/material";
import HelpGroupCard from "./HelpGroupCard";
import type { HelpGroupMeta } from "@/lib/help-content";

interface HelpOverviewGridProps {
  groups: HelpGroupMeta[];
}

// Stays a Server Component: `groups` is plain data, and each `HelpGroupCard`
// resolves its own `t`/`locale` client-side (see HelpGroupCard.tsx).
export default function HelpOverviewGrid({ groups }: HelpOverviewGridProps) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "1fr",
          sm: "repeat(2, 1fr)",
          md: "repeat(3, 1fr)",
          xl: "repeat(4, 1fr)",
        },
        gap: 2.5,
      }}
    >
      {groups.map((group) => (
        <HelpGroupCard key={group.slug} group={group} />
      ))}
    </Box>
  );
}
