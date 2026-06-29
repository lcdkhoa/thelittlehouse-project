import type { Metadata } from "next";
import PaymentSection from "@/components/Auth/PaymentSection";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.tabs.payment");
}

export default async function AccountPaymentPage() {
  const t = await getT();
  return (
    <PageContainer tier="wide">
      <PageHeader title={t("account.tabs.payment")} subtitle={t("account.payment.subtitle")} />
      <PaymentSection />
    </PageContainer>
  );
}
