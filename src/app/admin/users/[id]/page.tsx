import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth-server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import PageContainer from "@/components/PageContainer";
import UserActionsPanel from "./UserActionsPanel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function generateMetadata$inner({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const user = await getTenantDb().user.findUnique({
    where: { id },
    select: { name: true, email: true },
  });
  if (!user) return {};
  return pageTitleFromLabel(user.name?.trim() || user.email);
}

async function AdminUserDetailPage$inner({ params }: Params) {
  const { id } = await params;
  const me = await getCurrentUser();

  const user = await getTenantDb().user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      tier: true,
      tierStartedAt: true,
      tierExpiresAt: true,
      banned: true,
      banReason: true,
      emailVerified: true,
      createdAt: true,
    },
  });
  if (!user) notFound();

  // Active sessions via the admin plugin (storage-agnostic: DB or Redis).
  let sessions: { token: string; userAgent: string | null; createdAt: string }[] = [];
  try {
    const res = await auth.api.listUserSessions({ body: { userId: id }, headers: await headers() });
    sessions = (res.sessions ?? []).map((s) => ({
      token: s.token,
      userAgent: s.userAgent ?? null,
      createdAt: new Date(s.createdAt).toISOString(),
    }));
  } catch {
    sessions = [];
  }

  const audit = await getTenantDb().adminAuditLog.findMany({
    where: { targetId: id },
    orderBy: { createdAt: "desc" },
    take: 25,
    select: { id: true, action: true, actorEmail: true, createdAt: true },
  });

  return (
    <PageContainer tier="content">
      <UserActionsPanel
        user={{
          id: user.id,
          name: user.name,
          email: user.email,
          role: (user.role as "admin" | "teacher" | "student" | null) ?? "student",
          tier: user.tier ?? "free",
          tierStartedAt: user.tierStartedAt?.toISOString() ?? null,
          tierExpiresAt: user.tierExpiresAt?.toISOString() ?? null,
          banned: Boolean(user.banned),
          banReason: user.banReason,
          emailVerified: Boolean(user.emailVerified),
          createdAt: user.createdAt.toISOString(),
        }}
        sessions={sessions}
        audit={audit.map((a) => ({
          id: a.id,
          action: a.action,
          actorEmail: a.actorEmail,
          createdAt: a.createdAt.toISOString(),
        }))}
        isSelf={me?.id === user.id}
      />
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function AdminUserDetailPage(
  ...args: Parameters<typeof AdminUserDetailPage$inner>
) {
  return runRequestTenant(() => AdminUserDetailPage$inner(...args));
}
