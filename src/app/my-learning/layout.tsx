import AuthGuard from "@/components/AuthGuard";
import MyLearningNav from "./components/MyLearningNav";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The learner's home requires a signed-in user (any role — teachers/admins can
 *  be enrolled too). Renders the area sub-nav above the page, mirroring the
 *  account/admin/teach console layout. */
export default function MyLearningLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <MyLearningNav />
      {children}
    </AuthGuard>
  );
}
