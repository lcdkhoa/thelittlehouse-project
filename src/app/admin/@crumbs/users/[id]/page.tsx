import { RailCrumb, ShellCrumbs } from "@/components/AppShell/ShellCrumbs";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { requireAdminPage } from "@/lib/admin-page-guard";
import { prisma } from "@/lib/prisma";

export default async function AdminUserCrumbsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const actor = await getCurrentUser();
  if (actor?.role !== "admin") {
    return <RailCrumb />;
  }

  const { id } = await params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { name: true },
  });
  if (!user) {
    return <RailCrumb />;
  }

  const t = await getT();
  return (
    <ShellCrumbs
      items={[{ label: t("admin.nav.users"), href: "/admin/users" }, { label: user.name }]}
    />
  );
}
