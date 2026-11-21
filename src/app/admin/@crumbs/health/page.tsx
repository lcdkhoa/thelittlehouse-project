import { ShellCrumbs } from "@/components/AppShell/ShellCrumbs";
import { getT } from "@/i18n/server";
import { requireAdminPage } from "@/lib/admin-page-guard";

export default async function AdminHealthCrumbsPage() {
  await requireAdminPage();
  const t = await getT();
  return (
    <ShellCrumbs
      items={[
        { label: t("admin.health.crumbSystem"), href: "/admin/audits" },
        { label: t("admin.health.title") },
      ]}
    />
  );
}
