import type { Metadata } from "next";
import { Box } from "@mui/material";
import { prisma } from "@/lib/prisma";
import { listOverSeatOwnerIds } from "@/lib/class-seats";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import AdminPageHeader from "@/app/admin/components/AdminPageHeader";
import UsersToolbar, { CreateDemoAccountsButton } from "./UsersToolbar";
import UsersTable from "./UsersTable";
import { buildUsersWhere, isDemoOnlyFilter, isOverSeatsFilter } from "./build-where";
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
  tier?: string;
  filter?: string;
  page?: string;
  pageSize?: string;
}>;

export default async function AdminUsersPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const sp = await searchParams;
  const me = await getCurrentUser();
  const q = (sp.q ?? "").trim();
  const role = sp.role ?? "";
  const status = sp.status ?? "";
  const tier = sp.tier ?? "";
  const filter = sp.filter ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const pageSize = parsePageSize(sp.pageSize);

  // §13.8 luật 5: overSeats must be computed for ALL owners BEFORE paging.
  const overSeatIds = isOverSeatsFilter(filter) ? await listOverSeatOwnerIds() : null;
  const demoOnly = isDemoOnlyFilter(filter);

  const where = buildUsersWhere({ q, role, status, tier, overSeatIds, demoOnly });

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
        emailVerified: true,
        role: true,
        banned: true,
        createdAt: true,
        tier: true,
        tierExpiresAt: true,
        isDemo: true,
      },
    }),
    prisma.user.count({ where }),
  ]);

  return (
    <PageContainer tier="wide">
      <AdminPageHeader
        title={t("admin.users.title")}
        count={total}
        description={t("admin.users.subtitle")}
        actions={<CreateDemoAccountsButton />}
      />

      <Box sx={{ mb: 2 }}>
        <UsersToolbar
          initialQuery={q}
          initialRole={role}
          initialStatus={status}
          initialFilter={filter}
          initialTier={tier}
          showDemoButton={false}
        />
      </Box>

      <UsersTable
        users={users.map((u) => ({
          ...u,
          banned: Boolean(u.banned),
          emailVerified: Boolean(u.emailVerified),
          createdAt: u.createdAt.toISOString(),
          tierExpiresAt: u.tierExpiresAt ? u.tierExpiresAt.toISOString() : null,
          tier: u.tier ?? "free",
        }))}
        page={page}
        total={total}
        pageSize={pageSize}
        q={q}
        role={role}
        status={status}
        filter={filter}
        tier={tier}
        currentUserId={me?.id}
      />
    </PageContainer>
  );
}
