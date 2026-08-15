import "server-only";
import { prisma } from "@/lib/prisma";
import { COURSE_LEVELS } from "@/lib/validation";

// ─── Ba con số của hero landing (D-354 pha 5) ────────────────────────────────
// Spec §4: ba con số trên hero **phải đếm được từ dữ liệu thật**, không viết
// cứng. Một con số marketing sai là thứ người đọc bắt được ngay khi vào catalog
// và đếm được có 12 môn.
//
// Best-effort giống hệt khuôn `page.tsx` đang dùng cho `featured`/`plans`: DB
// hỏng thì trả số nền chứ không ném — trang chủ rỗng còn hơn trang chủ 500.
// ─────────────────────────────────────────────────────────────────────────────

export interface LandingStats {
  /** Số môn học (`Category`) trong danh mục. */
  subjectCount: number;
  /** Số cấp học — lấy từ danh sách chuẩn, không phải hằng số gõ tay. */
  levelCount: number;
  /** Hạn mức học sinh hoạt động của gói miễn phí. */
  freeStudentCap: number;
}

/** Số nền = giá trị seed đang chạy. Chỉ dùng khi dữ liệu thật không đọc được. */
export const LANDING_STATS_FALLBACK: LandingStats = {
  subjectCount: 20, // prisma/seed-content — 20 môn theo khung GDPT 2018
  levelCount: COURSE_LEVELS.length,
  freeStudentCap: 15, // prisma/seed-content/plans.ts — free.max_active_students
};

/** Chuỗi giá trị của `PlanFeature` → số dương, hoặc `null` nếu không dùng được. */
function positiveInt(value: string | null | undefined): number | null {
  if (!value) return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Số ghế của MỘT gói, đọc từ ô `PlanFeature` tương ứng (D-387). `null` khi gói
 * không có tính năng đó (`enabled: false`) HOẶC chưa đặt giá trị — hai chuyện
 * khác nhau nhưng cùng một kết quả hiển thị: dải giá im lặng về ghế, chứ không
 * in ra "null ghế".
 */
export function planSeatCap(
  cell: { value: string | null; enabled: boolean } | undefined,
): number | null {
  if (!cell?.enabled) return null;
  return positiveInt(cell.value);
}

export async function getLandingStats(): Promise<LandingStats> {
  try {
    const [subjectRows, capRow] = await Promise.all([
      prisma.category.count(),
      prisma.planFeature.findFirst({
        where: { plan: { key: "free" }, feature: { key: "max_active_students" } },
        select: { value: true },
      }),
    ]);

    return {
      // 0 môn nghĩa là danh mục chưa seed, không phải "nền tảng có 0 môn" —
      // quảng cáo con số đó vừa sai vừa tự bắn vào chân.
      subjectCount: subjectRows > 0 ? subjectRows : LANDING_STATS_FALLBACK.subjectCount,
      levelCount: COURSE_LEVELS.length,
      freeStudentCap: positiveInt(capRow?.value) ?? LANDING_STATS_FALLBACK.freeStudentCap,
    };
  } catch {
    return LANDING_STATS_FALLBACK;
  }
}
