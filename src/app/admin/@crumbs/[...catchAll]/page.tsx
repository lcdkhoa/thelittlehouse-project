import { RailCrumb } from "@/components/AppShell/ShellCrumbs";
import { requireAdminPage } from "@/lib/admin-page-guard";

export default async function AdminCrumbsCatchAllPage() {
  await requireAdminPage();
  return <RailCrumb />;
}
