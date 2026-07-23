import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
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

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("admin.users.title");
}

type SearchParams = Promise<{
  q?: string;
  role?: string;
  status?: string;
  page?: string;
  pageSize?: string;
}>;

async function AdminUsersPage$inner({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const role = sp.role ?? "";
  const status = sp.status ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const pageSize = parsePageSize(sp.pageSize);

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
    ...(status === "banned"
      ? { banned: true }
      : status === "active"
        ? { NOT: { banned: true } }
        : {}),
  };

  const [users, total] = await Promise.all([
    getTenantDb().user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, name: true, email: true, role: true, banned: true, createdAt: true },
    }),
    getTenantDb().user.count({ where }),
  ]);

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.users.title")} subtitle={t("admin.users.subtitle")} />

      <ModernPanel
        title={t("common.list")}
        count={total}
        toolbar={<UsersToolbar initialQuery={q} initialRole={role} initialStatus={status} />}
        bodyPadding={false}
      >
        <UsersTable
          users={users.map((u) => ({
            ...u,
            banned: Boolean(u.banned),
            createdAt: u.createdAt.toISOString(),
          }))}
          page={page}
          total={total}
          pageSize={pageSize}
          q={q}
          role={role}
          status={status}
        />
      </ModernPanel>
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function AdminUsersPage(...args: Parameters<typeof AdminUsersPage$inner>) {
  return runRequestTenant(() => AdminUsersPage$inner(...args));
}
