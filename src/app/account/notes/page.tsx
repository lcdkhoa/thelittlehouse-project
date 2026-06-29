import type { Metadata } from "next";
import NotesSection from "@/components/Auth/NotesSection";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.tabs.notes");
}

export default async function AccountNotesPage() {
  const t = await getT();
  return (
    <PageContainer tier="wide">
      <PageHeader title={t("account.tabs.notes")} subtitle={t("account.notes.subtitle")} />
      <NotesSection />
    </PageContainer>
  );
}
