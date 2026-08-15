import type { Metadata } from "next";
import { Container } from "@mui/material";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import { getT } from "@/i18n/server";
import CertificateLookup from "./CertificateLookup";

// ─── /verify — nhập mã chứng chỉ (D-388) ─────────────────────────────────────
// Đối xứng với `/verify/[code]`: cùng khung `Container maxWidth="sm"` + breadcrumb
// nên hai bước của cùng một việc trông như một trang, không như hai trang lạ.
//
// Trang này KHÔNG chạm DB nên không cần `force-dynamic`; việc tra cứu do
// `/verify/[code]` làm.
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("verify.lookupTitle") };
}

export default async function VerifyLookupPage() {
  const t = await getT();

  return (
    <Container maxWidth="sm" sx={{ py: 6 }}>
      <ModernBreadcrumb
        items={[{ label: t("common.home"), href: "/" }, { label: t("verify.lookupTitle") }]}
        sx={{ mb: 2 }}
      />
      <CertificateLookup />
    </Container>
  );
}
