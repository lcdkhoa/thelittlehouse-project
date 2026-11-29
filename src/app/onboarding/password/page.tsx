import { redirect } from "next/navigation";
import { needsPasswordChange } from "@/components/AuthGuard/needsPasswordChange";
import { HOME } from "@/configs/constants";
import { getCurrentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/safe-next";
import ForcedPasswordForm from "./ForcedPasswordForm";

export const dynamic = "force-dynamic";

export default async function OnboardingPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!needsPasswordChange(user)) redirect(HOME);

  const sp = await searchParams;
  const rawNext = Array.isArray(sp.next) ? sp.next.at(-1) : sp.next;
  const next = safeNextPath(rawNext);

  return <ForcedPasswordForm next={next} />;
}
