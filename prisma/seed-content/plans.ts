/** Reference subscription catalog. Admin-editable later via /admin/plans. */

export const SEED_PLANS = [
  {
    key: "free",
    name: "Gói Cơ bản",
    rank: 0,
    priceAmount: null,
    badge: null,
    order: 0,
    isActive: true,
    description: "Bắt đầu học và dạy miễn phí.",
  },
  {
    key: "premium",
    name: "Gói Nâng Cao",
    rank: 1,
    priceAmount: 179000,
    badge: "Phổ biến",
    order: 1,
    isActive: true,
    description: "Mở khóa toàn bộ công cụ học tập và giảng dạy.",
  },
  {
    key: "ultra",
    name: "Gói Cao Cấp",
    rank: 2,
    priceAmount: 529000,
    badge: "Tốt nhất",
    order: 2,
    isActive: true,
    description: "Tất cả của Premium, cộng phân tích nâng cao và xuất dữ liệu.",
  },
] as const;

export const SEED_FEATURES = [
  {
    key: "rich_editor_math",
    name: "Soạn nội dung nâng cao (công thức toán / ký hiệu / màu)",
    category: "Giảng dạy",
    icon: "FunctionsOutlined",
    order: 0,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null as string | null,
  },
  {
    key: "device_limit",
    name: "Số thiết bị đăng nhập đồng thời",
    category: "Tài khoản",
    icon: "DevicesOutlined",
    order: 1,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "thiết bị",
  },
  {
    key: "max_students_per_course",
    name: "Số học sinh tối đa mỗi khóa",
    category: "Giảng dạy",
    icon: "GroupsOutlined",
    order: 2,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "học sinh",
  },
  {
    key: "max_active_students",
    name: "Số học sinh hoạt động (toàn tài khoản)",
    category: "Giảng dạy",
    icon: "GroupsOutlined",
    order: 3,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "học sinh",
  },
  {
    key: "bandwidth_gb_per_month",
    name: "Băng thông xem video mỗi tháng",
    category: "Soạn thảo",
    icon: "CloudOutlined",
    order: 29,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "GB",
  },
  {
    key: "autosave",
    name: "Tự động lưu khi soạn bài",
    category: "Soạn thảo",
    icon: "SaveOutlined",
    order: 4,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "quiz_import_docx",
    name: "Nhập đề từ file Word (.docx)",
    category: "Soạn thảo",
    icon: "UploadFileOutlined",
    order: 5,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "priority_support",
    name: "Hỗ trợ ưu tiên",
    category: "Hỗ trợ",
    icon: "SupportAgentOutlined",
    order: 6,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "max_private_courses",
    name: "Số khóa học riêng tư",
    category: "Giảng dạy",
    icon: null,
    order: 7,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "khóa",
  },
  {
    key: "module_access_lock",
    name: "Khóa truy cập chương (mật khẩu / lịch mở)",
    category: "Giảng dạy",
    icon: null,
    order: 8,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "customize_appearance",
    name: "Tùy biến trang trí khóa học (màu accent & nền nội dung)",
    category: "Tùy biến",
    icon: null,
    order: 9,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "subject_icon_pack",
    name: "Bộ biểu tượng theo môn học",
    category: "Tùy biến",
    icon: null,
    // 32 = next free slot, NOT 10 (D-357). It shipped as 10, which `course_certificate`
    // already owned; `/pricing` (page.tsx:57), `/admin/plans` (page.tsx:30) and
    // `entitlements.ts:51` all sort by `order`, so the tie let the two rows swap
    // places between requests. Appending is also what external_embed (30) and
    // lesson_attachment_max_mb (31) did — renumbering the middle would rewrite
    // every row's order on the next seed, which production deliberately avoids.
    order: 32,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "course_certificate",
    name: "Cấp chứng chỉ hoàn thành khóa học",
    category: "Giảng dạy",
    icon: "WorkspacePremiumOutlined",
    order: 10,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "max_assignments_per_course",
    name: "Số bài tập tối đa mỗi khóa",
    category: "Giảng dạy",
    icon: "AssignmentOutlined",
    order: 11,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "bài tập",
  },
  {
    key: "grading_rubric",
    name: "Chấm điểm theo tiêu chí (rubric)",
    category: "Giảng dạy",
    icon: "RuleOutlined",
    order: 12,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "gradebook_export",
    name: "Xuất sổ điểm ra CSV",
    category: "Giảng dạy",
    icon: "FileDownloadOutlined",
    order: 13,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "question_bank_size",
    name: "Số câu hỏi trong ngân hàng",
    category: "Soạn thảo",
    icon: "InventoryOutlined",
    order: 14,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "câu hỏi",
  },
  {
    key: "quiz_random_pool",
    name: "Trộn đề & rút ngẫu nhiên",
    category: "Soạn thảo",
    icon: "ShuffleOutlined",
    order: 15,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "announcement_email",
    name: "Gửi email thông báo cho học viên",
    category: "Giảng dạy",
    icon: "MailOutlined",
    order: 16,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "co_teachers_per_course",
    name: "Số trợ giảng mỗi khóa",
    category: "Giảng dạy",
    icon: "PeopleOutlined",
    order: 17,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "người",
  },
  {
    key: "live_sessions",
    name: "Lên lịch buổi học trực tuyến",
    category: "Giảng dạy",
    icon: "VideocamOutlined",
    order: 18,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "quiz_media",
    name: "Chèn ảnh/video vào câu hỏi & đáp án",
    category: "Soạn thảo",
    icon: "PermMediaOutlined",
    order: 19,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "interactive_chart",
    name: "Câu hỏi biểu đồ tương tác (tròn / cột / miền)",
    category: "Soạn thảo",
    icon: "PieChartOutlined",
    order: 20,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "course_backup_restore",
    name: "Sao lưu & khôi phục khóa học",
    category: "Soạn thảo",
    icon: "SettingsBackupRestoreOutlined",
    order: 21,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "interactive_classification",
    name: "Câu hỏi kéo-thả phân loại",
    category: "Soạn thảo",
    icon: "CategoryOutlined",
    order: 22,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "question_groups",
    name: "Câu hỏi nhóm (nhiều bài con dùng chung đề)",
    category: "Soạn thảo",
    icon: "AccountTreeOutlined",
    order: 23,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "quiz_proctoring",
    name: "Giám sát bài kiểm tra",
    category: "Giảng dạy",
    icon: "PolicyOutlined",
    order: 24,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "audio_upload_max_mb",
    name: "Dung lượng tối đa mỗi file audio tải lên",
    category: "Soạn thảo",
    icon: "AudiotrackOutlined",
    order: 25,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "MB",
  },
  {
    key: "video_upload_max_mb",
    name: "Dung lượng tối đa mỗi video tải lên",
    category: "Soạn thảo",
    icon: "VideoFileOutlined",
    order: 26,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "MB",
  },
  {
    key: "video_upload_max_resolution",
    name: "Độ phân giải video tối đa",
    category: "Soạn thảo",
    icon: "HighQualityOutlined",
    order: 27,
    valueType: "enum",
    enumOptions: ["1080p", "1440p"] as string[],
    unit: null,
  },
  {
    key: "storage_max_mb",
    name: "Tổng dung lượng lưu trữ media",
    category: "Soạn thảo",
    icon: "CloudOutlined",
    order: 28,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "MB",
  },
  {
    key: "external_embed",
    name: "Nhúng nội dung tương tác từ nguồn ngoài (PhET, GeoGebra…)",
    category: "Soạn thảo",
    icon: "IntegrationInstructionsOutlined",
    // 29 đã bị bandwidth_gb_per_month giữ — `order` KHÔNG tăng đơn điệu theo vị
    // trí trong file, đừng lấy giá trị cuối file làm max.
    order: 30,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "lesson_attachment_max_mb",
    name: "Dung lượng tối đa mỗi tệp đính kèm",
    category: "Soạn thảo",
    icon: "AttachFileOutlined",
    order: 31,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "MB",
  },
] as const;

/**
 * Explicit matrix. boolean → { enabled }. number/enum → { enabled, value }.
 *
 * D-272 repricing. Fences sit where real cost or real revenue is (active
 * students, bandwidth, storage, co-teachers) and are loosened where marginal
 * cost is zero (questions, assignments, courses) — a cheap fence only adds
 * friction without protecting anything. Values mirror §6 of
 * docs/html/pricing-analysis-2026-07-27.html; the Enterprise column there is
 * NOT seeded (no 4th plan yet — sold by contract, see the TODO in D-272).
 */
export const SEED_MATRIX: Record<string, Record<string, { enabled: boolean; value?: string }>> = {
  free: {
    device_limit: { enabled: true, value: "1" },
    max_students_per_course: { enabled: true, value: "15" },
    max_active_students: { enabled: true, value: "15" },
    max_private_courses: { enabled: true, value: "1" },
    max_assignments_per_course: { enabled: true, value: "3" },
    question_bank_size: { enabled: true, value: "150" },
    co_teachers_per_course: { enabled: true, value: "0" },
    audio_upload_max_mb: { enabled: true, value: "20" },
    video_upload_max_mb: { enabled: true, value: "0" },
    // Free cannot upload video at all (0 MB), so the resolution cell is left
    // DISABLED rather than given a value — an enabled "1080p" would advertise a
    // capability the size cap already denies.
    video_upload_max_resolution: { enabled: false },
    storage_max_mb: { enabled: true, value: "500" },
    bandwidth_gb_per_month: { enabled: true, value: "5" },
    lesson_attachment_max_mb: { enabled: true, value: "10" },
  },
  premium: {
    rich_editor_math: { enabled: true },
    device_limit: { enabled: true, value: "3" },
    max_students_per_course: { enabled: true, value: "60" },
    max_active_students: { enabled: true, value: "60" },
    autosave: { enabled: true },
    quiz_import_docx: { enabled: true },
    max_private_courses: { enabled: true, value: "10" },
    module_access_lock: { enabled: true },
    customize_appearance: { enabled: true },
    subject_icon_pack: { enabled: true },
    max_assignments_per_course: { enabled: true, value: "40" },
    grading_rubric: { enabled: true },
    question_bank_size: { enabled: true, value: "2000" },
    quiz_random_pool: { enabled: true },
    // Owner decision 2026-07-28: Premium keeps 1 co-teacher, Ultra 5 — i.e. the
    // levels already running in production. This deliberately DROPS the §5.4
    // idea of using co-teachers as the fence that pushes scale onto the higher
    // tier (which proposed 0 / 3), because the tier it was meant to push toward
    // (Enterprise) does not exist yet and cutting an entitlement people already
    // have buys nothing.
    co_teachers_per_course: { enabled: true, value: "1" },
    live_sessions: { enabled: true },
    quiz_media: { enabled: true },
    external_embed: { enabled: true },
    interactive_classification: { enabled: true },
    question_groups: { enabled: true },
    // Both were switched on for Premium by hand in /admin/plans, outside the
    // seed. Owner confirmed on 2026-07-28 to KEEP them (D-273), so they are
    // written down here rather than left as silent drift that the next seed
    // would revert. They are authoring quality, not scale — consistent with
    // "Premium gets the full authoring toolkit" (§6).
    interactive_chart: { enabled: true },
    announcement_email: { enabled: true },
    audio_upload_max_mb: { enabled: true, value: "100" },
    video_upload_max_mb: { enabled: true, value: "1500" },
    video_upload_max_resolution: { enabled: true, value: "1080p" },
    storage_max_mb: { enabled: true, value: "10000" },
    bandwidth_gb_per_month: { enabled: true, value: "60" },
    lesson_attachment_max_mb: { enabled: true, value: "50" },
  },
  ultra: {
    rich_editor_math: { enabled: true },
    device_limit: { enabled: true, value: "3" },
    max_students_per_course: { enabled: true, value: "200" },
    max_active_students: { enabled: true, value: "200" },
    autosave: { enabled: true },
    quiz_import_docx: { enabled: true },
    priority_support: { enabled: true },
    max_private_courses: { enabled: true, value: "40" },
    module_access_lock: { enabled: true },
    customize_appearance: { enabled: true },
    subject_icon_pack: { enabled: true },
    course_certificate: { enabled: true },
    max_assignments_per_course: { enabled: true, value: "999999" },
    grading_rubric: { enabled: true },
    gradebook_export: { enabled: true },
    question_bank_size: { enabled: true, value: "20000" },
    quiz_random_pool: { enabled: true },
    announcement_email: { enabled: true },
    // See the Premium cell: owner set 1 / 5, not §5.4's 0 / 3.
    co_teachers_per_course: { enabled: true, value: "5" },
    live_sessions: { enabled: true },
    quiz_media: { enabled: true },
    external_embed: { enabled: true },
    interactive_chart: { enabled: true },
    interactive_classification: { enabled: true },
    question_groups: { enabled: true },
    quiz_proctoring: { enabled: true },
    course_backup_restore: { enabled: true },
    audio_upload_max_mb: { enabled: true, value: "200" },
    video_upload_max_mb: { enabled: true, value: "5000" },
    // 4K left the consumer tiers (P0.4): ~234.000₫ to encode one 60-minute
    // lecture is more than a month's subscription.
    video_upload_max_resolution: { enabled: true, value: "1440p" },
    storage_max_mb: { enabled: true, value: "60000" },
    bandwidth_gb_per_month: { enabled: true, value: "300" },
    lesson_attachment_max_mb: { enabled: true, value: "200" },
  },
};

/**
 * Purchasable prices per plan per interval (VND).
 *
 * MONTH only, on purpose (owner decision 2026-07-31): a seeded QUARTER/YEAR price
 * goes stale the moment the admin edits the monthly price in `/admin/plans` — which
 * is exactly what happened after D-284, leaving quarterly/yearly costing MORE than
 * paying monthly. Longer terms are therefore **not seeded at all**: an unpriced term
 * simply is not for sale (`/pricing` hides the tab, checkout answers INVALID_PLAN),
 * and the admin prices it — with its own saving badge — when they want to sell it.
 *
 * MONTH must exist for every paid plan: proration derives everything from that row
 * (see subscription-core.ts). It is seeded as a STARTING value only — `seedPlanPrices`
 * never overwrites a price that already exists, so re-running the seed on a live DB
 * cannot undo the admin's pricing.
 */
export const SEED_PLAN_PRICES: {
  planKey: string;
  interval: "MONTH" | "QUARTER" | "YEAR";
  amount: number;
}[] = [
  { planKey: "premium", interval: "MONTH", amount: 179000 },
  { planKey: "ultra", interval: "MONTH", amount: 529000 },
];
