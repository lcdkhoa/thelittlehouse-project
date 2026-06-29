import AuthGuard from "@/components/AuthGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The notification inbox requires a signed-in user (any role). */
export default function NotificationLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}
