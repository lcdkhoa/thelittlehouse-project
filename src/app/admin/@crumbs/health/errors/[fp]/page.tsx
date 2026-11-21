import { ShellCrumbs } from "@/components/AppShell/ShellCrumbs";
import { getT } from "@/i18n/server";
import { requireAdminPage } from "@/lib/admin-page-guard";

export default async function AdminHealthErrorCrumbsPage() {
  await requireAdminPage();
  const t = await getT();
  return (
    <ShellCrumbs
      items={[
        { label: t("admin.health.crumbSystem"), href: "/admin/audits" },
        { label: t("admin.health.title"), href: "/admin/health" },
        { label: t("admin.health.tabErrors"), href: "/admin/health?tab=errors" },
        { label: t("admin.health.errorDetail") },
      ]}
    />
  );
}
