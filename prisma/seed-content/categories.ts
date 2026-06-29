/**
 * Seed taxonomy for course subject classification (lĩnh vực/môn) — see Decision
 * Log D-96. A fixed, GDPT-2018-aligned set: 5 groups × ~20 categories. This is the
 * single source of truth the seed upserts into the `categories` table (keyed by
 * `slug`, so re-seeding is idempotent and edits to names propagate). Admin CRUD for
 * categories is deferred; until then, add/rename here and re-run `npm run db:seed`.
 *
 * `name` / `groupName` are LocalizedString-shaped ({ en, vi }) and read in the UI
 * via `resolveLocale`. `group` is the stable group slug used to render grouped
 * pickers + filter chips; `groupName` is denormalized onto each row so a single
 * `category.findMany` is enough to render group headers.
 */

export type SeedCategory = {
  slug: string;
  name: { en: string; vi: string };
  group: string;
  groupName: { en: string; vi: string };
  sortOrder: number;
};

type Group = {
  slug: string;
  name: { en: string; vi: string };
  items: { slug: string; en: string; vi: string }[];
};

const GROUPS: Group[] = [
  {
    slug: "khtn-cong-nghe",
    name: { en: "Natural Sciences & Technology", vi: "Khoa học tự nhiên & Công nghệ" },
    items: [
      { slug: "toan", en: "Mathematics", vi: "Toán học" },
      { slug: "vat-ly", en: "Physics", vi: "Vật lý" },
      { slug: "hoa-hoc", en: "Chemistry", vi: "Hóa học" },
      { slug: "sinh-hoc", en: "Biology", vi: "Sinh học" },
      { slug: "khtn", en: "Integrated Natural Sciences", vi: "Khoa học tự nhiên (tích hợp)" },
      { slug: "tin-hoc", en: "Informatics & IT", vi: "Tin học & CNTT" },
      { slug: "cong-nghe", en: "Technology – STEM", vi: "Công nghệ – STEM" },
    ],
  },
  {
    slug: "khxh-nhan-van",
    name: { en: "Social Sciences & Humanities", vi: "Khoa học xã hội & Nhân văn" },
    items: [
      { slug: "ngu-van", en: "Literature", vi: "Ngữ văn" },
      { slug: "lich-su", en: "History", vi: "Lịch sử" },
      { slug: "dia-ly", en: "Geography", vi: "Địa lý" },
      { slug: "gdkt-pl", en: "Economics & Law Education", vi: "Giáo dục kinh tế & pháp luật" },
      { slug: "gdcd", en: "Civic Education", vi: "Giáo dục công dân" },
    ],
  },
  {
    slug: "ngoai-ngu",
    name: { en: "Foreign Languages", vi: "Ngoại ngữ" },
    items: [
      { slug: "tieng-anh", en: "English", vi: "Tiếng Anh" },
      { slug: "ngoai-ngu-khac", en: "Other Languages", vi: "Ngoại ngữ khác" },
    ],
  },
  {
    slug: "nghe-thuat-the-chat",
    name: { en: "Arts & Physical Education", vi: "Nghệ thuật & Thể chất" },
    items: [
      { slug: "am-nhac", en: "Music", vi: "Âm nhạc" },
      { slug: "my-thuat", en: "Fine Arts", vi: "Mỹ thuật" },
      { slug: "the-chat", en: "Physical Education", vi: "Giáo dục thể chất" },
    ],
  },
  {
    slug: "ky-nang-tich-hop",
    name: { en: "Skills & Integrated", vi: "Kỹ năng & Tích hợp" },
    items: [
      { slug: "ky-nang-song", en: "Life Skills", vi: "Kỹ năng sống" },
      { slug: "huong-nghiep", en: "Career Guidance", vi: "Hướng nghiệp" },
      { slug: "lien-mon", en: "Interdisciplinary Topics", vi: "Chuyên đề liên môn" },
    ],
  },
];

/** Flattened seed rows with a global `sortOrder` (group order, then item order). */
export const SEED_CATEGORIES: SeedCategory[] = GROUPS.flatMap((g, gi) =>
  g.items.map((it, ii) => ({
    slug: it.slug,
    name: { en: it.en, vi: it.vi },
    group: g.slug,
    groupName: g.name,
    sortOrder: gi * 100 + ii,
  })),
);
