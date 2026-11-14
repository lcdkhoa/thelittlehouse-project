import type { PDFImage, rgb } from "pdf-lib";
import type { CertFonts, CertRenderData } from "../cert-generator";

/** Context passed to every built-in template draw function. */
export interface DrawCtx {
  fonts: CertFonts;
  qrImage: PDFImage;
  logo: PDFImage | null;
  signature: PDFImage | null;
  accent: ReturnType<typeof rgb>;
  data: CertRenderData;
}

/** Localized fixed labels shared by all built-in templates. */
export const CERT_LABELS = {
  vi: {
    heading: "CHỨNG NHẬN HOÀN THÀNH",
    intro: "Chứng nhận rằng",
    completed: "đã hoàn thành khoá học",
    on: "vào ngày",
    idLabel: "Mã chứng chỉ",
  },
  en: {
    heading: "CERTIFICATE OF COMPLETION",
    intro: "This certifies that",
    completed: "has successfully completed",
    on: "on",
    idLabel: "Credential ID",
  },
} as const;

export function formatCertDate(d: Date, lang: "vi" | "en"): string {
  return new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(d);
}
