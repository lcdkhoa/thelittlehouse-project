import { getRequestBrand } from "@/brands/server";
import AuthGuard from "@/components/AuthGuard";
import OwnSkinBoundary from "@/themes/OwnSkinBoundary";
import TeachNav from "./components/TeachNav";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Teacher area guard: only teacher/admin may author courses. Renders the area
 *  sub-nav above the page (mirrors the admin console layout). The teacher's own
 *  theme skin (D-181) is applied to the whole studio subtree. */
export default async function TeachLayout({ children }: { children: React.ReactNode }) {
  const brand = await getRequestBrand();
  return (
    <AuthGuard roles={["teacher", "admin"]}>
      <OwnSkinBoundary hostBrandId={brand.id}>
        <TeachNav />
        {children}
      </OwnSkinBoundary>
    </AuthGuard>
  );
}
