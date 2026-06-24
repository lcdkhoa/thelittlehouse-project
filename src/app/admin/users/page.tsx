import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { Container, Typography } from "@mui/material";
import { prisma } from "@/lib/prisma";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import UsersToolbar from "./UsersToolbar";
import UsersTable from "./UsersTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.users.title");
}

const PAGE_SIZE = 20;

type SearchParams = Promise<{ q?: string; role?: string; status?: string; page?: string }>;

export default async function AdminUsersPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const role = sp.role ?? "";
  const status = sp.status ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const where: Prisma.UserWhereInput = {
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(role ? { role } : {}),
    ...(status === "banned" ? { banned: true } : status === "active" ? { NOT: { banned: true } } : {}),
  };

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: { id: true, name: true, email: true, role: true, banned: true },
    }),
    prisma.user.count({ where }),
  ]);

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h3" sx={{ mb: 0.5 }}>
        {t("admin.users.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t("admin.users.subtitle")}
      </Typography>

      <UsersToolbar initialQuery={q} initialRole={role} initialStatus={status} />
      <UsersTable
        users={users.map((u) => ({ ...u, banned: Boolean(u.banned) }))}
        page={page}
        total={total}
        pageSize={PAGE_SIZE}
        q={q}
        role={role}
        status={status}
      />
    </Container>
  );
}
