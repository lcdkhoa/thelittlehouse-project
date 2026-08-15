import type { Metadata } from "next";
import { getRequestBrand } from "@/brands/server";
import LegalDocumentView from "@/components/Legal/LegalDocumentView";
import { LEGAL_COPY, LEGAL_EFFECTIVE_DATE } from "@/components/Legal/content";
import { formatLegalDate } from "@/components/Legal/format";
import { getLocale, getT } from "@/i18n/server";

// ─── /privacy — Chính sách bảo mật (D-388) ───────────────────────────────────
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { title: LEGAL_COPY[locale].privacy.title };
}

export default async function PrivacyPage() {
  const locale = await getLocale();
  const t = await getT();
  const brand = await getRequestBrand();

  return (
    <LegalDocumentView
      doc={LEGAL_COPY[locale].privacy}
      effectiveDate={formatLegalDate(LEGAL_EFFECTIVE_DATE, locale)}
      homeLabel={t("common.home")}
      contactEmail={brand.support?.email}
    />
  );
}
