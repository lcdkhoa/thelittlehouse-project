import "server-only";
import { getBrand } from "@/brands/registry";
import { FEATURES } from "@/configs/features";
import { generateCertCode } from "./cert-code";
import { renderCertificate, type CertAnchor, type CertRenderData } from "./cert-generator";
import { hasManagedMembership } from "./class-roster";
import { hasFeatureForTier } from "./entitlements";
import { createTransactionalNotification } from "./notifications";
import { prisma } from "./prisma";
import { effectiveTier } from "./subscription-core";
import { getCertAssetUrl, isCourseCertAssetKey, uploadCertPdf } from "@/utils/cert-storage";

/**
 * Certificate service. `checkAndIssueCert` runs after every lesson-completion
 * write. It issues a certificate only when: no cert exists yet (idempotent), the
 * course has cert issuance enabled, the course OWNER is still Ultra-entitled, and
 * the learner has completed 100% of required lessons. It snapshots the data,
 * renders a PDF, stores it in R2, persists a `Certificate` row, and notifies the
 * learner. Never throws into the completion response.
 */

const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";

/**
 * Whether the learner has completed 100% of the course's REQUIRED lessons.
 * Server-side definition of "course completed" — shared by cert issuance and
 * the unenroll guard (D-150).
 */
export async function isCourseComplete(userId: string, courseId: string): Promise<boolean> {
  const requiredTotal = await prisma.lesson.count({
    where: { module: { courseId }, optional: false },
  });
  if (requiredTotal === 0) return false;
  const completedCount = await prisma.lessonProgress.count({
    where: { userId, status: "COMPLETED", lesson: { optional: false, module: { courseId } } },
  });
  return completedCount >= requiredTotal;
}

/**
 * Đủ điều kiện NHẬN chứng chỉ: phải đã từng ở một lớp MANAGED của khóa (§5.9).
 * Học viên tự học không nhận chứng chỉ — đó là một trong những thứ nằm sau lằn
 * ranh trả phí, và lằn ranh này tự cưỡng chế: muốn né phí thì phải bỏ roster + sổ
 * điểm + chấm bài + chứng chỉ.
 *
 * Đọc `ClassMembership` kể cả hàng đã `leftAt` ⇒ **từng vào lớp là vĩnh viễn đủ
 * điều kiện** (§13.8 luật 7): học xong kỳ, lớp kết thúc, chuyển sang lớp OPEN —
 * không được vì thế mà mất chứng chỉ. Sai về phía an toàn, cố ý.
 */
export async function isEligibleForCertificate(userId: string, courseId: string): Promise<boolean> {
  return hasManagedMembership(userId, courseId);
}

/** Fetch remote asset bytes (branding logo/signature) for rendering, or null. */
async function fetchAsset(
  key: string | null,
  courseId: string,
  kind: "branding" | "template",
): Promise<Buffer | null> {
  if (!key) return null;
  if (!isCourseCertAssetKey(key, courseId, kind)) return null;
  const url = await getCertAssetUrl(key);
  if (!url) return null;
  const res = await fetch(url);
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

export async function checkAndIssueCert(userId: string, courseId: string): Promise<void> {
  try {
    // 1. Idempotent: already issued?
    const existing = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true },
    });
    if (existing) return;

    // 2. Config present + enabled?
    const config = await prisma.courseCertConfig.findUnique({ where: { courseId } });
    if (!config || !config.enabled) return;

    // 3. Owner still entitled (Ultra)?
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: {
        title: true,
        owner: { select: { tier: true, tierExpiresAt: true, brandId: true } },
      },
    });
    if (!course) return;
    const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
    if (!(await hasFeatureForTier(ownerTier, FEATURES.COURSE_CERTIFICATE))) return;

    // Free learners (OPEN-only) never get a certificate (§5.9).
    if (!(await isEligibleForCertificate(userId, courseId))) return;

    // 4. 100% complete?
    if (!(await isCourseComplete(userId, courseId))) return;

    // 5. Snapshot data.
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    const studentName = user?.name?.trim() || "Học sinh";
    const courseTitle = course.title?.trim() || "Khoá học";
    const language = config.language === "en" ? "en" : "vi";

    // 6. Unique code (retry on collision).
    let code = generateCertCode();
    for (let i = 0; i < 5; i++) {
      const clash = await prisma.certificate.findUnique({ where: { code }, select: { id: true } });
      if (!clash) break;
      code = generateCertCode();
    }

    const renderData: CertRenderData = {
      studentName,
      courseTitle,
      issuerName: config.issuerName,
      issuerTitle: config.issuerTitle,
      completionDate: new Date(),
      code,
      verifyUrl: `${APP_URL}/verify/${code}`,
      language,
    };

    const isCustom = config.mode === "custom";
    const [logoBytes, signatureBytes, uploadBytes] = await Promise.all([
      fetchAsset(config.logoKey, courseId, "branding"),
      fetchAsset(config.signatureKey, courseId, "branding"),
      isCustom ? fetchAsset(config.uploadKey, courseId, "template") : Promise.resolve(null),
    ]);

    // 7. Render PDF (built-in template, or custom uploaded template + anchors).
    const pdf = await renderCertificate(
      {
        mode: isCustom ? "custom" : "builtin",
        templateId: config.templateId,
        // Accent fallback follows the course OWNER's brand (D-154): the
        // client-brand teacher's courses issue certs in their identity.
        accentColor: config.accentColor || getBrand(course.owner?.brandId).ramps.primary[600],
        logoBytes,
        signatureBytes,
        uploadBytes,
        uploadType: config.uploadType as "image" | "pdf" | null,
        anchors: (config.anchors as unknown as CertAnchor[] | null) ?? null,
      },
      renderData,
    );

    // 8. Create the row first (need the id for the file key), then upload + patch.
    const cert = await prisma.certificate.create({
      data: {
        code,
        userId,
        courseId,
        studentName,
        courseTitle,
        issuerName: config.issuerName,
        language,
        fileKey: "",
      },
      select: { id: true },
    });
    const fileKey = await uploadCertPdf(cert.id, pdf);
    await prisma.certificate.update({ where: { id: cert.id }, data: { fileKey } });

    // 9. Notify the learner.
    await createTransactionalNotification({
      userId,
      title: "🎓 Chứng chỉ của bạn đã sẵn sàng!",
      body: `Chúc mừng! Bạn đã hoàn thành khoá học "${courseTitle}". Nhấn vào đây để tải chứng chỉ.`,
      ctaUrl: `/my-learning/certificates`,
      icon: "EmojiEvents",
      data: { courseId, code },
    });
  } catch (err) {
    console.error("[cert-service] Failed to issue certificate:", err);
  }
}
