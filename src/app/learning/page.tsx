import type { Metadata } from "next";
import Landing from "@/components/Landing";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getLandingData } from "@/lib/landing-data";
import { siteBaseUrl } from "@/lib/site-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("landing.meta.learning.title"),
    description: t("landing.meta.learning.description"),
    alternates: {
      canonical: `${siteBaseUrl()}/learning`,
    },
  };
}

export default async function LearningLandingPage() {
  const user = await getCurrentUser();
  const data = await getLandingData();
  return <Landing lane="student" viewerRole={user?.role ?? null} {...data} />;
}
