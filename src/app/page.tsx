import { redirect } from "next/navigation";
import Landing from "@/components/Landing";
import { getCurrentUser } from "@/lib/auth";
import { homeFor } from "@/lib/home-for";
import { getLandingData } from "@/lib/landing-data";

// Signed-in visitors go straight to their role's home page; everyone else gets
// the marketing landing (D-433, D-444).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));

  const data = await getLandingData();
  return <Landing lane="teacher" viewerRole={null} {...data} />;
}
