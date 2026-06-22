import AuthGuard from "@/components/AuthGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The course area requires a signed-in user (any role). */
export default function CoursesLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}
