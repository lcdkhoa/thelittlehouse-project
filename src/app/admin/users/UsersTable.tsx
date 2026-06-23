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
import { useRouter } from "nextjs-toploader/app";
import { useTranslation } from "@/contexts/LocaleContext";

interface Row {
  id: string;
  name: string;
  email: string;
  role: string | null;
  banned: boolean;
}

function roleColor(role: string | null): "default" | "error" | "info" {
  if (role === "admin") return "error";
  if (role === "teacher") return "info";
  return "default";
}

/**
 * User table + pager. Client component because rows/pager use `component={Link}`,
 * which RSC can't pass to a MUI client component (see Decision Log D-19). The
 * server page does the data fetch and hands plain, serializable props here.
 */
export default function UsersTable({
  users,
  page,
  total,
  pageSize,
  q,
  role,
  status,
}: {
  users: Row[];
  page: number;
  total: number;
  pageSize: number;
  q: string;
  role: string;
  status: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const roleLabel = (r: string | null) =>
    r === "admin"
      ? t("admin.roles.admin")
      : r === "teacher"
        ? t("admin.roles.teacher")
        : t("admin.roles.student");

  const pageHref = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (role) params.set("role", role);
    if (status) params.set("status", status);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `/admin/users?${qs}` : "/admin/users";
  };

  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const hasPrev = page > 1;
  const hasNext = page * pageSize < total;

  return (
    <>
      <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t("admin.users.colName")}</TableCell>
              <TableCell>{t("admin.users.colEmail")}</TableCell>
              <TableCell>{t("admin.users.colRole")}</TableCell>
              <TableCell>{t("admin.users.colStatus")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4}>
                  <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                    {t("admin.users.empty")}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              users.map((u) => (
                <TableRow
                  key={u.id}
                  hover
                  onClick={() => router.push(`/admin/users/${u.id}`)}
                  sx={{ cursor: "pointer" }}
                >
                  <TableCell>{u.name}</TableCell>
                  <TableCell>{u.email}</TableCell>
                  <TableCell>
                    <Chip size="small" color={roleColor(u.role)} label={roleLabel(u.role)} />
                  </TableCell>
                  <TableCell>
                    {u.banned ? (
                      <Chip size="small" color="warning" label={t("admin.users.banned")} />
                    ) : (
                      <Chip size="small" variant="outlined" label={t("admin.users.active")} />
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Box>

      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mt: 2 }}>
        <Typography variant="caption" color="text.secondary">
          {t("admin.users.pageInfo", { from, to, total })}
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button
            component={Link}
            href={pageHref(page - 1)}
            size="small"
            disabled={!hasPrev}
            tabIndex={hasPrev ? 0 : -1}
          >
            {t("admin.users.prev")}
          </Button>
          <Button
            component={Link}
            href={pageHref(page + 1)}
            size="small"
            disabled={!hasNext}
            tabIndex={hasNext ? 0 : -1}
          >
            {t("admin.users.next")}
          </Button>
        </Stack>
      </Stack>
    </>
  );
}
