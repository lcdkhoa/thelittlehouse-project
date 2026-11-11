"use client";

import { Box, Typography } from "@mui/material";
import type { WeekMilestone } from "./content";

export interface WeekStripProps {
  title: string;
  milestones: WeekMilestone[];
}

/**
 * Dải 4 mốc thời gian "Một tuần dạy học" / "Một ngày học của bạn" (D-444).
 * Bố cục sổ điểm (ledger) với đường chỉ đỏ lề trái.
 */
export default function WeekStrip({ title, milestones }: WeekStripProps) {
  return (
    <Box
      component="section"
      sx={{
        bgcolor: "var(--lh-surface-raised, rgba(0, 0, 0, 0.02))",
        py: { xs: 6, md: 10 },
      }}
    >
      <Box
        sx={{
          width: "100%",
          maxWidth: 1240,
          mx: "auto",
          px: { xs: 2.5, sm: 4, md: 5 },
          display: "flex",
          flexDirection: "column",
          gap: { xs: 3.5, md: 5 },
          minWidth: 0,
        }}
      >
        <Typography
          component="h2"
          variant="h4"
          sx={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            maxWidth: "24ch",
            minWidth: 0,
          }}
        >
          {title}
        </Typography>

        <Box
          sx={{
            "--lh-margin-w": { xs: "80px", sm: "144px" },
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
          }}
        >
          {milestones.map((m, index) => {
            const isLast = index === milestones.length - 1;
            return (
              <Box
                key={m.when}
                sx={{
                  display: "grid",
                  gridTemplateColumns: "var(--lh-margin-w) minmax(0, 1fr)",
                  minWidth: 0,
                }}
              >
                <Box
                  sx={{
                    py: 2.25,
                    pr: { xs: 1.5, sm: 2 },
                    textAlign: "right",
                    borderRight: "2px solid",
                    borderColor: "var(--lh-margin-rule, #ef4444)",
                    minWidth: 0,
                  }}
                >
                  <Typography
                    component="span"
                    variant="subtitle1"
                    sx={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 700,
                      color: "var(--lh-pen, #dc2626)",
                      minWidth: 0,
                    }}
                  >
                    {m.when}
                  </Typography>
                </Box>
                <Box
                  sx={{
                    py: 2.25,
                    pl: { xs: 2, sm: 3 },
                    borderBottom: isLast ? "none" : "1px solid",
                    borderColor: "divider",
                    minWidth: 0,
                  }}
                >
                  <Typography
                    component="h3"
                    variant="subtitle1"
                    sx={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 700,
                      m: 0,
                      minWidth: 0,
                    }}
                  >
                    {m.title}
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{
                      color: "text.secondary",
                      mt: 0.5,
                      maxWidth: "62ch",
                      minWidth: 0,
                    }}
                  >
                    {m.body}
                  </Typography>
                </Box>
              </Box>
            );
          })}
        </Box>
      </Box>
    </Box>
  );
}
