"use client";

import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import ModernChip from "@/components/ModernChip";
import { useTranslation } from "@/contexts/LocaleContext";
import TimeMargin, { timeMarginCellSx } from "../components/TimeMargin";

interface Item {
  id: string;
  type: string;
  title: string;
  publishAt: string;
  expiresAt: string | null;
}

/** Recent broadcasts (audience = ALL), newest first. */
export default function BroadcastList({ items }: { items: Item[] }) {
  const { t } = useTranslation();

  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: "divider",
        borderRadius: "var(--lh-radius-md)",
        overflow: "hidden",
        bgcolor: "background.paper",
      }}
    >
      {items.length === 0 ? (
        <Typography variant="body2" sx={{ color: "text.secondary", p: 2 }}>
          {t("admin.notifications.none")}
        </Typography>
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{
                    ...timeMarginCellSx,
                    display: { xs: "none", sm: "table-cell" },
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.notifications.colSentAt")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.notifications.colTitle")}
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: "var(--lh-text-2xs)",
                    color: "text.secondary",
                    bgcolor: "action.hover",
                    py: 1.25,
                  }}
                >
                  {t("admin.notifications.type")}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((n) => (
                <TableRow key={n.id} hover>
                  <TableCell
                    sx={{
                      ...timeMarginCellSx,
                      display: { xs: "none", sm: "table-cell" },
                    }}
                  >
                    <TimeMargin at={n.publishAt} />
                  </TableCell>
                  <TableCell sx={{ maxWidth: 0 }}>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 700,
                        minWidth: 0,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {n.title}
                    </Typography>
                    <Box
                      sx={{
                        display: { xs: "block", sm: "none" },
                        color: "text.secondary",
                        fontSize: "var(--lh-text-xs)",
                        mt: 0.25,
                        "& span": { textAlign: "left" },
                      }}
                    >
                      <TimeMargin at={n.publishAt} />
                    </Box>
                  </TableCell>
                  <TableCell>
                    <ModernChip
                      tone={n.type === "MARKETING" ? "son" : "neutral"}
                      label={t(
                        n.type === "MARKETING"
                          ? "admin.notifications.typeMarketing"
                          : "admin.notifications.typeSystem",
                      )}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}
