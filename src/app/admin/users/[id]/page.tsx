import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/lib/auth-server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import UserActionsPanel from "./UserActionsPanel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { name: true, email: true },
  });
  if (!user) return {};
  return pageTitleFromLabel(user.name?.trim() || user.email);
}

export default async function AdminUserDetailPage({ params }: Params) {
  const { id } = await params;
  const me = await getCurrentUser();

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      tier: true,
      tierStartedAt: true,
      tierExpiresAt: true,
      bonusSeats: true,
      bonusSeatsExpiresAt: true,
      banned: true,
      banReason: true,
      emailVerified: true,
      createdAt: true,
      isDemo: true,
      demoFirstLoginAt: true,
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

  const audit = await prisma.adminAuditLog.findMany({
    where: { targetId: id },
    orderBy: { createdAt: "desc" },
    take: 25,
    select: { id: true, action: true, actorEmail: true, createdAt: true },
  });

  return (
    <PageContainer tier="content">
      <Suspense fallback={null}>
        <UserActionsPanel
          user={{
            id: user.id,
            name: user.name,
            email: user.email,
            role: (user.role as "admin" | "teacher" | "student" | null) ?? "student",
            tier: user.tier ?? "free",
            tierStartedAt: user.tierStartedAt?.toISOString() ?? null,
            tierExpiresAt: user.tierExpiresAt?.toISOString() ?? null,
            bonusSeats: user.bonusSeats,
            bonusSeatsExpiresAt: user.bonusSeatsExpiresAt?.toISOString() ?? null,
            banned: Boolean(user.banned),
            banReason: user.banReason,
            emailVerified: Boolean(user.emailVerified),
            createdAt: user.createdAt.toISOString(),
            isDemo: Boolean(user.isDemo),
            demoFirstLoginAt: user.demoFirstLoginAt?.toISOString() ?? null,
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
      </Suspense>
    </PageContainer>
  );
}
