/** Reference subscription catalog. Admin-editable later via /admin/plans. */

export const SEED_PLANS = [
  {
    key: "free",
    name: "Gói Miễn phí",
    rank: 0,
    priceAmount: null,
    badge: null,
    order: 0,
    isActive: true,
    description: "Bắt đầu học và dạy miễn phí.",
  },
  {
    key: "premium",
    name: "Gói Premium",
    rank: 1,
    priceAmount: 99000,
    badge: "Phổ biến",
    order: 1,
    isActive: true,
    description: "Mở khóa toàn bộ công cụ học tập và giảng dạy.",
  },
  {
    key: "ultra",
    name: "Gói Ultra",
    rank: 2,
    priceAmount: 199000,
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
    key: "max_courses",
    name: "Số khóa học tối đa",
    category: "Giảng dạy",
    icon: "SchoolOutlined",
    order: 2,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "khóa",
  },
  {
    key: "max_students_per_course",
    name: "Số học sinh tối đa mỗi khóa",
    category: "Giảng dạy",
    icon: "GroupsOutlined",
    order: 3,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "học sinh",
  },
  {
    key: "quiz_retries",
    name: "Số lần làm lại bài kiểm tra",
    category: "Học tập",
    icon: "ReplayOutlined",
    order: 4,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "lần",
  },
  {
    key: "autosave",
    name: "Tự động lưu khi soạn bài",
    category: "Soạn thảo",
    icon: "SaveOutlined",
    order: 5,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "quiz_import_docx",
    name: "Nhập đề từ file Word (.docx)",
    category: "Soạn thảo",
    icon: "UploadFileOutlined",
    order: 6,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
  {
    key: "priority_support",
    name: "Hỗ trợ ưu tiên",
    category: "Hỗ trợ",
    icon: "SupportAgentOutlined",
    order: 7,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
] as const;

/** Explicit matrix. boolean → { enabled }. number/enum → { enabled, value }. */
export const SEED_MATRIX: Record<string, Record<string, { enabled: boolean; value?: string }>> = {
  free: {
    device_limit: { enabled: true, value: "2" },
    max_courses: { enabled: true, value: "3" },
    max_students_per_course: { enabled: true, value: "30" },
    quiz_retries: { enabled: true, value: "3" },
  },
  premium: {
    rich_editor_math: { enabled: true },
    device_limit: { enabled: true, value: "5" },
    max_courses: { enabled: true, value: "25" },
    max_students_per_course: { enabled: true, value: "200" },
    quiz_retries: { enabled: true, value: "10" },
    autosave: { enabled: true },
    quiz_import_docx: { enabled: true },
  },
  ultra: {
    rich_editor_math: { enabled: true },
    device_limit: { enabled: true, value: "10" },
    max_courses: { enabled: true, value: "200" },
    max_students_per_course: { enabled: true, value: "2000" },
    quiz_retries: { enabled: true, value: "999" },
    autosave: { enabled: true },
    quiz_import_docx: { enabled: true },
    priority_support: { enabled: true },
  },
};

/** Purchasable prices per plan per interval (VND). Yearly ≈ 20% off (10 months). */
export const SEED_PLAN_PRICES: { planKey: string; interval: "MONTH" | "YEAR"; amount: number }[] = [
  { planKey: "premium", interval: "MONTH", amount: 99000 },
  { planKey: "premium", interval: "YEAR", amount: 990000 }, // 99k × 10
  { planKey: "ultra", interval: "MONTH", amount: 199000 },
  { planKey: "ultra", interval: "YEAR", amount: 1990000 }, // 199k × 10
];
