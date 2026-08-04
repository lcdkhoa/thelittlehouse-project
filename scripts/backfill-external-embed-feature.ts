/**
 * D-325 — backfill hàng catalog cho `external_embed`.
 *
 * Thêm key vào `prisma/seed-content/plans.ts` KHÔNG tự tạo row trong DB. Mà
 * `/admin/plans` chỉ vẽ những feature CÓ row DB — `PlansManager.tsx:87-96` lọc
 * bỏ entry registry chưa seed (`.filter(r => r.feature !== undefined)`). Nên
 * trước khi chạy script này, `external_embed` **không hiện ra** ở màn admin và
 * cũng không bật tay được; giáo viên Premium vẫn thấy ổ khoá vì registry
 * fail-closed `false`.
 *
 * CỐ Ý KHÔNG dùng `npm run db:seed`: `seed.ts:99-103` upsert TOÀN BỘ ma trận với
 * `update: data`, mà production đã lệch seed ở nhiều ô được tune có chủ đích
 * (device_limit, max_private_courses, co_teachers…). Re-seed sẽ âm thầm revert
 * chúng. Script này chạm đúng MỘT key và không đụng gì khác — cùng khuôn với
 * scripts/backfill-storage-feature.ts (D-269 P0.1).
 *
 * Idempotent — chạy lại được. In ra kết quả từng plan.
 *
 *   npx tsx scripts/backfill-external-embed-feature.ts
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { config } from "dotenv";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";

config({ path: ".env.local" });
config();

const FEATURE_KEY = "external_embed";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const def = SEED_FEATURES.find((f) => f.key === FEATURE_KEY);
  if (!def) throw new Error(`${FEATURE_KEY} missing from SEED_FEATURES`);

  const data = {
    name: def.name,
    category: def.category,
    icon: def.icon,
    order: def.order,
    valueType: def.valueType,
    enumOptions: [...def.enumOptions],
    unit: def.unit ?? null,
  };
  const feature = await prisma.feature.upsert({
    where: { key: FEATURE_KEY },
    create: { key: FEATURE_KEY, ...data },
    update: data,
  });
  console.log(`✓ Feature ${FEATURE_KEY} (${feature.id})`);

  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  for (const plan of plans) {
    const cell = SEED_MATRIX[plan.key]?.[FEATURE_KEY];
    // `free` cố ý KHÔNG có cell — bỏ qua, không tạo row enabled=false thừa.
    if (!cell) {
      console.log(`  (bỏ qua plan "${plan.key}" — không có cell trong SEED_MATRIX)`);
      continue;
    }
    const cellData = { enabled: cell.enabled, value: cell.value ?? null };
    await prisma.planFeature.upsert({
      where: { planId_featureId: { planId: plan.id, featureId: feature.id } },
      create: { planId: plan.id, featureId: feature.id, ...cellData },
      update: cellData,
    });
    console.log(`  ✓ ${plan.key}: enabled=${cellData.enabled}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
