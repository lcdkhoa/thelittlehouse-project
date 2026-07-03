/** UI metadata for built-in cert templates. Draw logic lives in src/lib/cert-templates/. */
export const CERT_TEMPLATES = [
  { id: "classic", labelKey: "certs.template.classic", thumb: "/images/certs/thumb-classic.svg" },
  { id: "modern", labelKey: "certs.template.modern", thumb: "/images/certs/thumb-modern.svg" },
  { id: "elegant", labelKey: "certs.template.elegant", thumb: "/images/certs/thumb-elegant.svg" },
] as const;

export type CertTemplateId = (typeof CERT_TEMPLATES)[number]["id"];
