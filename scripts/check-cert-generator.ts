import fs from "fs";
import path from "path";
import { renderCertificate, CERT_TEMPLATE_IDS } from "../src/lib/cert-generator";

const outDir = process.env.SCRATCH || ".";

async function main() {
  for (const id of CERT_TEMPLATE_IDS) {
    for (const language of ["vi", "en"] as const) {
      const pdf = await renderCertificate(
        { mode: "builtin", templateId: id, accentColor: "#1e6091", logoBytes: null, signatureBytes: null },
        {
          studentName: language === "vi" ? "Nguyễn Văn Ánh" : "Jane Doe",
          courseTitle: language === "vi" ? "Lập trình Web cơ bản" : "Intro to Web Development",
          issuerName: "Little House",
          issuerTitle: language === "vi" ? "Giảng viên" : "Instructor",
          completionDate: new Date("2026-07-03"),
          code: "LH-7K3D-9QX2",
          verifyUrl: "https://example.com/verify/LH-7K3D-9QX2",
          language,
        },
      );
      if (pdf.length < 2000) throw new Error(`${id}/${language}: PDF suspiciously small (${pdf.length} bytes)`);
      if (pdf.subarray(0, 5).toString() !== "%PDF-") throw new Error(`${id}/${language}: not a PDF`);
      fs.writeFileSync(path.join(outDir, `cert-${id}-${language}.pdf`), pdf);
      console.log(`  ✓ ${id}/${language}: ${pdf.length} bytes`);
    }
  }
  console.log("✓ all built-in templates render");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
