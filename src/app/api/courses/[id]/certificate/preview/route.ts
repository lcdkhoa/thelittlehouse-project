import type { NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { renderCertificate, type CertRenderData } from "@/lib/cert-generator";
import { getCertAssetUrl } from "@/utils/cert-storage";
import { certConfigSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function fetchAsset(key: string | null | undefined): Promise<Buffer | null> {
  if (!key) return null;
  const url = await getCertAssetUrl(key);
  if (!url) return null;
  const res = await fetch(url);
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}

// ─── POST /api/courses/[id]/certificate/preview ───────────────────────────────
// Render a sample certificate with the SUBMITTED (possibly unsaved) config so the
// teacher can preview before saving. Returns the PDF bytes inline.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const c = certConfigSchema.parse(await req.json());
    const language = c.language === "en" ? "en" : "vi";
    const [logoBytes, signatureBytes] = await Promise.all([
      fetchAsset(c.logoKey),
      fetchAsset(c.signatureKey),
    ]);
    const data: CertRenderData = {
      studentName: language === "en" ? "Jane Doe" : "Nguyễn Văn A",
      courseTitle: language === "en" ? "Sample Course Title" : "Tên khóa học mẫu",
      issuerName: c.issuerName ?? null,
      issuerTitle: c.issuerTitle ?? null,
      completionDate: new Date(),
      code: "LH-XXXX-XXXX",
      verifyUrl: `${process.env.NEXT_PUBLIC_APP_URL || ""}/verify/LH-XXXX-XXXX`,
      language,
    };
    const pdf = await renderCertificate(
      {
        mode: c.mode === "custom" ? "custom" : "builtin",
        templateId: c.templateId ?? "classic",
        accentColor: c.accentColor ?? "#1e6091",
        logoBytes,
        signatureBytes,
        anchors: null,
      },
      data,
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline; filename=preview.pdf",
      },
    });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/certificate/preview");
  }
}
