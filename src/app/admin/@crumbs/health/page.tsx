import { TrailCrumbs } from "@/components/AppShell/ShellCrumbs";
import { getT } from "@/i18n/server";

export default async function AdminHealthCrumbsPage() {
  const t = await getT();
  return (
    <TrailCrumbs
      trail={[
        { label: t("admin.health.crumbSystem"), href: "/admin/audits" },
        { label: t("admin.health.title") },
      ]}
    />
  );
}
