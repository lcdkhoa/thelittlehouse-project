import { redirect } from "next/navigation";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { getCurrentUser } from "@/lib/auth";
import Landing from "@/components/Landing";

// Signed-in visitors go straight to the course list; everyone else gets the
// weather-aware landing (Brick). Reading the session opts this route into
// dynamic rendering.
export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect(DEFAULT_ROUTE);
  return <Landing />;
}
