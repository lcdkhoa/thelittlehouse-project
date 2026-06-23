"use client";

import {
  Box,
  Button,
  Chip,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import Link from "next/link";
import { useTranslation } from "@/contexts/LocaleContext";

interface Row {
  id: string;
  slug: string;
  title: string;
  visibility: "DRAFT" | "PRIVATE" | "PUBLIC";
  ownerEmail: string | null;
}

/**
 * Admin course table. Client component (rows' action buttons use
 * `component={Link}`, which RSC can't hand to a MUI client component — D-19).
 */
export default function CoursesTable({ courses }: { courses: Row[] }) {
  const { t } = useTranslation();

  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, overflowX: "auto" }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{t("admin.courses.colTitle")}</TableCell>
            <TableCell>{t("admin.courses.colOwner")}</TableCell>
            <TableCell>{t("admin.courses.colVisibility")}</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {courses.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4}>
                <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                  {t("admin.courses.empty")}
                </Typography>
              </TableCell>
            </TableRow>
          ) : (
            courses.map((c) => (
              <TableRow key={c.id} hover>
                <TableCell>{c.title}</TableCell>
                <TableCell>{c.ownerEmail ?? "—"}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    color={c.visibility === "PUBLIC" ? "success" : "info"}
                    label={
                      c.visibility === "PUBLIC"
                        ? t("teach.visibility.public")
                        : t("teach.visibility.private")
                    }
                  />
                </TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
                    <Button component={Link} href={`/courses/${c.slug}`} size="small">
                      {t("admin.courses.open")}
                    </Button>
                    <Button component={Link} href={`/admin/courses/${c.id}`} size="small">
                      {t("admin.courses.progress")}
                    </Button>
                    <Button component={Link} href={`/teach/courses/${c.id}`} size="small">
                      {t("admin.courses.edit")}
                    </Button>
                  </Stack>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </Box>
  );
}
