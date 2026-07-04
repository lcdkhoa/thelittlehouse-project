import fs from "fs";
import path from "path";
import { renderCertificate, CERT_TEMPLATE_IDS } from "../src/lib/cert-generator";

const outDir = process.env.SCRATCH || ".";

async function main() {
  for (const id of CERT_TEMPLATE_IDS) {
    for (const language of ["vi", "en"] as const) {
      const pdf = await renderCertificate(
        {
          mode: "builtin",
          templateId: id,
          accentColor: "#1e6091",
          logoBytes: null,
          signatureBytes: null,
        },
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
      if (pdf.length < 2000)
        throw new Error(`${id}/${language}: PDF suspiciously small (${pdf.length} bytes)`);
      if (pdf.subarray(0, 5).toString() !== "%PDF-")
        throw new Error(`${id}/${language}: not a PDF`);
      fs.writeFileSync(path.join(outDir, `cert-${id}-${language}.pdf`), pdf);
      console.log(`  ✓ ${id}/${language}: ${pdf.length} bytes`);
    }
  }
  // Custom mode: reuse a built-in render as a PDF "template" and overlay anchors.
  const base = await renderCertificate(
    { mode: "builtin", templateId: "classic", accentColor: "#1e6091" },
    {
      studentName: "",
      courseTitle: "",
      issuerName: null,
      issuerTitle: null,
      completionDate: new Date("2026-07-03"),
      code: "LH-0000-0000",
      verifyUrl: "https://example.com/verify/LH-0000-0000",
      language: "vi",
    },
  );
  const custom = await renderCertificate(
    {
      mode: "custom",
      uploadBytes: base,
      uploadType: "pdf",
      anchors: [
        {
          field: "studentName",
          x: 0.5,
          y: 0.45,
          fontSize: 0.06,
          color: "#222222",
          align: "center",
          font: "script",
        },
        {
          field: "qr",
          x: 0.85,
          y: 0.85,
          fontSize: 0.12,
          color: "#000000",
          align: "center",
          font: "sans",
        },
      ],
    },
    {
      studentName: "Trần Thị Bình",
      courseTitle: "Khóa học tùy chỉnh",
      issuerName: "Little House",
      issuerTitle: "Giảng viên",
      completionDate: new Date("2026-07-03"),
      code: "LH-CU5T-0M99",
      verifyUrl: "https://example.com/verify/LH-CU5T-0M99",
      language: "vi",
    },
  );
  if (custom.subarray(0, 5).toString() !== "%PDF-") throw new Error("custom: not a PDF");
  fs.writeFileSync(path.join(outDir, "cert-custom.pdf"), custom);
  console.log(`  ✓ custom/pdf: ${custom.length} bytes`);

  console.log("✓ all built-in templates render");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
