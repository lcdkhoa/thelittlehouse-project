import type { Metadata } from "next";
import { getRequestBrand } from "@/brands/server";
import LegalDocumentView from "@/components/Legal/LegalDocumentView";
import { LEGAL_COPY, LEGAL_EFFECTIVE_DATE } from "@/components/Legal/content";
import { getLocale, getT } from "@/i18n/server";
import { formatLegalDate } from "@/components/Legal/format";

// ─── /terms — Điều khoản dịch vụ (D-388) ─────────────────────────────────────
// Server component: ngôn ngữ đọc từ cookie (`LocaleContext` ghi cookie rồi
// refresh), nên nút VI/EN ở header đổi được cả trang này.
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { title: LEGAL_COPY[locale].terms.title };
}

export default async function TermsPage() {
  const locale = await getLocale();
  const t = await getT();
  const brand = await getRequestBrand();

  return (
    <LegalDocumentView
      doc={LEGAL_COPY[locale].terms}
      effectiveDate={formatLegalDate(LEGAL_EFFECTIVE_DATE, locale)}
      homeLabel={t("common.home")}
      contactEmail={brand.support?.email}
    />
  );
}
