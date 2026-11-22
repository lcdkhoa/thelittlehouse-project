import { emailFromVerifyToken } from "@/lib/verify-token-email";
import ConfirmVerifyForm from "./ConfirmVerifyForm";

export const dynamic = "force-dynamic";

/** First value of a query param (Next gives `string | string[] | undefined`). */
function firstValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * Verification-link landing page (spec §3.1.3). The address being verified is
 * decoded from the signed token on the server — `?email=` is never trusted.
 * The form itself is client-side (it posts and navigates), so no Suspense is
 * needed: nothing here reads `useSearchParams` from a client tree.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = firstValue(params.token);
  const next = firstValue(params.next);
  const email = await emailFromVerifyToken(token);
  return <ConfirmVerifyForm token={token} next={next} email={email} />;
}
