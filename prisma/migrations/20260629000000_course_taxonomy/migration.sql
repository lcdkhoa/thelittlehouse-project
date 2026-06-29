-- Course classification: free-text `category` → controlled two-axis taxonomy.
-- Adds the `categories` lookup table (subject/lĩnh vực) + `CourseLevel` enum
-- (cấp học), seeds the GDPT-2018-aligned vocabulary as reference data, best-effort
-- maps existing free-text categories to the new FK, then drops the old column.
-- Destructive (drops `courses.category`) — hand-authored per CLAUDE.md. See D-96.

-- CreateEnum
CREATE TYPE "littlehouse"."CourseLevel" AS ENUM ('TIEU_HOC', 'THCS', 'THPT', 'DAI_HOC', 'NGUOI_DI_LAM', 'MOI_CAP');

-- CreateTable: controlled course-category vocabulary
CREATE TABLE "littlehouse"."categories" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "group" TEXT NOT NULL,
    "groupName" JSONB NOT NULL,
    "icon" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "littlehouse"."categories"("slug");

-- CreateIndex
CREATE INDEX "categories_group_idx" ON "littlehouse"."categories"("group");

-- Seed reference data (mirrors prisma/seed-content/categories.ts; ids are
-- deterministic so re-running db:seed upserts the same rows by slug).
INSERT INTO "littlehouse"."categories" ("id", "slug", "name", "group", "groupName", "sortOrder") VALUES
  ('cat_toan',           'toan',           jsonb_build_object('en','Mathematics','vi','Toán học'),                   'khtn-cong-nghe',      jsonb_build_object('en','Natural Sciences & Technology','vi','Khoa học tự nhiên & Công nghệ'), 0),
  ('cat_vat-ly',         'vat-ly',         jsonb_build_object('en','Physics','vi','Vật lý'),                          'khtn-cong-nghe',      jsonb_build_object('en','Natural Sciences & Technology','vi','Khoa học tự nhiên & Công nghệ'), 1),
  ('cat_hoa-hoc',        'hoa-hoc',        jsonb_build_object('en','Chemistry','vi','Hóa học'),                       'khtn-cong-nghe',      jsonb_build_object('en','Natural Sciences & Technology','vi','Khoa học tự nhiên & Công nghệ'), 2),
  ('cat_sinh-hoc',       'sinh-hoc',       jsonb_build_object('en','Biology','vi','Sinh học'),                        'khtn-cong-nghe',      jsonb_build_object('en','Natural Sciences & Technology','vi','Khoa học tự nhiên & Công nghệ'), 3),
  ('cat_khtn',           'khtn',           jsonb_build_object('en','Integrated Natural Sciences','vi','Khoa học tự nhiên (tích hợp)'), 'khtn-cong-nghe', jsonb_build_object('en','Natural Sciences & Technology','vi','Khoa học tự nhiên & Công nghệ'), 4),
  ('cat_tin-hoc',        'tin-hoc',        jsonb_build_object('en','Informatics & IT','vi','Tin học & CNTT'),         'khtn-cong-nghe',      jsonb_build_object('en','Natural Sciences & Technology','vi','Khoa học tự nhiên & Công nghệ'), 5),
  ('cat_cong-nghe',      'cong-nghe',      jsonb_build_object('en','Technology – STEM','vi','Công nghệ – STEM'),      'khtn-cong-nghe',      jsonb_build_object('en','Natural Sciences & Technology','vi','Khoa học tự nhiên & Công nghệ'), 6),
  ('cat_ngu-van',        'ngu-van',        jsonb_build_object('en','Literature','vi','Ngữ văn'),                      'khxh-nhan-van',       jsonb_build_object('en','Social Sciences & Humanities','vi','Khoa học xã hội & Nhân văn'), 100),
  ('cat_lich-su',        'lich-su',        jsonb_build_object('en','History','vi','Lịch sử'),                         'khxh-nhan-van',       jsonb_build_object('en','Social Sciences & Humanities','vi','Khoa học xã hội & Nhân văn'), 101),
  ('cat_dia-ly',         'dia-ly',         jsonb_build_object('en','Geography','vi','Địa lý'),                        'khxh-nhan-van',       jsonb_build_object('en','Social Sciences & Humanities','vi','Khoa học xã hội & Nhân văn'), 102),
  ('cat_gdkt-pl',        'gdkt-pl',        jsonb_build_object('en','Economics & Law Education','vi','Giáo dục kinh tế & pháp luật'), 'khxh-nhan-van', jsonb_build_object('en','Social Sciences & Humanities','vi','Khoa học xã hội & Nhân văn'), 103),
  ('cat_gdcd',           'gdcd',           jsonb_build_object('en','Civic Education','vi','Giáo dục công dân'),       'khxh-nhan-van',       jsonb_build_object('en','Social Sciences & Humanities','vi','Khoa học xã hội & Nhân văn'), 104),
  ('cat_tieng-anh',      'tieng-anh',      jsonb_build_object('en','English','vi','Tiếng Anh'),                       'ngoai-ngu',           jsonb_build_object('en','Foreign Languages','vi','Ngoại ngữ'), 200),
  ('cat_ngoai-ngu-khac', 'ngoai-ngu-khac', jsonb_build_object('en','Other Languages','vi','Ngoại ngữ khác'),          'ngoai-ngu',           jsonb_build_object('en','Foreign Languages','vi','Ngoại ngữ'), 201),
  ('cat_am-nhac',        'am-nhac',        jsonb_build_object('en','Music','vi','Âm nhạc'),                           'nghe-thuat-the-chat', jsonb_build_object('en','Arts & Physical Education','vi','Nghệ thuật & Thể chất'), 300),
  ('cat_my-thuat',       'my-thuat',       jsonb_build_object('en','Fine Arts','vi','Mỹ thuật'),                      'nghe-thuat-the-chat', jsonb_build_object('en','Arts & Physical Education','vi','Nghệ thuật & Thể chất'), 301),
  ('cat_the-chat',       'the-chat',       jsonb_build_object('en','Physical Education','vi','Giáo dục thể chất'),    'nghe-thuat-the-chat', jsonb_build_object('en','Arts & Physical Education','vi','Nghệ thuật & Thể chất'), 302),
  ('cat_ky-nang-song',   'ky-nang-song',   jsonb_build_object('en','Life Skills','vi','Kỹ năng sống'),                'ky-nang-tich-hop',    jsonb_build_object('en','Skills & Integrated','vi','Kỹ năng & Tích hợp'), 400),
  ('cat_huong-nghiep',   'huong-nghiep',   jsonb_build_object('en','Career Guidance','vi','Hướng nghiệp'),            'ky-nang-tich-hop',    jsonb_build_object('en','Skills & Integrated','vi','Kỹ năng & Tích hợp'), 401),
  ('cat_lien-mon',       'lien-mon',       jsonb_build_object('en','Interdisciplinary Topics','vi','Chuyên đề liên môn'), 'ky-nang-tich-hop', jsonb_build_object('en','Skills & Integrated','vi','Kỹ năng & Tích hợp'), 402);

-- AlterTable: add new classification columns
ALTER TABLE "littlehouse"."courses"
  ADD COLUMN "categoryId" TEXT,
  ADD COLUMN "level" "littlehouse"."CourseLevel" NOT NULL DEFAULT 'MOI_CAP';

-- Best-effort map existing free-text categories to the new FK (match on slug or
-- the localized vi/en name, case/whitespace-insensitive). Unmatched → NULL.
UPDATE "littlehouse"."courses" c
  SET "categoryId" = cat."id"
  FROM "littlehouse"."categories" cat
  WHERE c."category" IS NOT NULL
    AND lower(btrim(c."category")) IN (lower(cat."name"->>'vi'), lower(cat."name"->>'en'), cat."slug");

-- AddForeignKey
ALTER TABLE "littlehouse"."courses"
  ADD CONSTRAINT "courses_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "littlehouse"."categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "courses_categoryId_idx" ON "littlehouse"."courses"("categoryId");

-- Drop the old free-text column
ALTER TABLE "littlehouse"."courses" DROP COLUMN "category";
