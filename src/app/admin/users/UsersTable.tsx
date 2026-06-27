"use client";

import {
  Box,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernPagination from "@/components/ModernPagination";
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

  const pageParams: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
  };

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

      <Box sx={{ mt: 2 }}>
        <ModernPagination
          page={page}
          pageSize={pageSize}
          total={total}
          basePath="/admin/users"
          params={pageParams}
        />
      </Box>
    </>
  );
}
