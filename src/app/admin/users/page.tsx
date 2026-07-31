import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { listOverSeatOwnerIds } from "@/lib/class-seats";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernPanel from "@/components/ModernPanel";
import UsersToolbar from "./UsersToolbar";
import UsersTable from "./UsersTable";
import { parsePageSize } from "@/components/ModernTable/constants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.users.title");
}

type SearchParams = Promise<{
  q?: string;
  role?: string;
  status?: string;
  filter?: string;
  page?: string;
  pageSize?: string;
}>;

export default async function AdminUsersPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const role = sp.role ?? "";
  const status = sp.status ?? "";
  const filter = sp.filter ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const pageSize = parsePageSize(sp.pageSize);

  // §13.8 luật 5: overSeats must be computed for ALL owners BEFORE paging.
  const overSeatIds = filter === "overSeats" ? await listOverSeatOwnerIds() : null;

  const where: Prisma.UserWhereInput = {
    ...(overSeatIds
      ? {
          id: overSeatIds.length > 0 ? { in: overSeatIds } : { in: [] }, // empty result set when nobody is over
        }
      : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(role ? { role } : {}),
    ...(status === "banned"
      ? { banned: true }
      : status === "active"
        ? { NOT: { banned: true } }
        : {}),
  };

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        banned: true,
        createdAt: true,
        tier: true,
      },
    }),
    prisma.user.count({ where }),
  ]);

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.users.title")} subtitle={t("admin.users.subtitle")} />

      <ModernPanel
        title={t("common.list")}
        count={total}
        toolbar={
          <UsersToolbar
            initialQuery={q}
            initialRole={role}
            initialStatus={status}
            initialFilter={filter}
          />
        }
        bodyPadding={false}
      >
        <UsersTable
          users={users.map((u) => ({
            ...u,
            banned: Boolean(u.banned),
            createdAt: u.createdAt.toISOString(),
            tier: u.tier ?? "free",
          }))}
          page={page}
          total={total}
          pageSize={pageSize}
          q={q}
          role={role}
          status={status}
          filter={filter}
        />
      </ModernPanel>
    </PageContainer>
  );
}
