/** Reference subscription catalog. Admin-editable later via /admin/plans. */

export const SEED_PLANS = [
  { key: "free", name: "Gói Miễn phí", rank: 0, priceAmount: null, badge: null, order: 0, isActive: true,
    description: "Bắt đầu học và dạy miễn phí." },
  { key: "premium", name: "Gói Premium", rank: 1, priceAmount: 99000, badge: "Phổ biến", order: 1, isActive: true,
    description: "Mở khóa toàn bộ công cụ học tập và giảng dạy." },
  { key: "ultra", name: "Gói Ultra", rank: 2, priceAmount: 199000, badge: "Tốt nhất", order: 2, isActive: true,
    description: "Tất cả của Premium, cộng phân tích nâng cao và xuất dữ liệu." },
] as const;

export const SEED_FEATURES = [
  { key: "ad_free", name: "Học không quảng cáo", category: "Học tập", icon: "BlockOutlined", order: 0 },
  { key: "offline_download", name: "Tải tài liệu học offline", category: "Học tập", icon: "DownloadOutlined", order: 1 },
  { key: "certificates", name: "Nhận chứng chỉ hoàn thành", category: "Học tập", icon: "WorkspacePremiumOutlined", order: 2 },
  { key: "unlimited_attempts", name: "Làm quiz không giới hạn lượt", category: "Học tập", icon: "ReplayOutlined", order: 3 },
  { key: "discussions", name: "Thảo luận trong bài học", category: "Học tập", icon: "ForumOutlined", order: 4 },
  { key: "priority_support", name: "Hỗ trợ ưu tiên", category: "Hỗ trợ", icon: "SupportAgentOutlined", order: 5 },
  { key: "create_course", name: "Tạo khóa học", category: "Giảng dạy", icon: "AddCircleOutlineOutlined", order: 6 },
  { key: "unlimited_courses", name: "Tạo khóa học không giới hạn", category: "Giảng dạy", icon: "AllInclusiveOutlined", order: 7 },
  { key: "video_lessons", name: "Bài giảng video", category: "Giảng dạy", icon: "OndemandVideoOutlined", order: 8 },
  { key: "rich_editor_math", name: "Soạn nội dung nâng cao (công thức toán / ký hiệu / màu)", category: "Giảng dạy", icon: "FunctionsOutlined", order: 9 },
  { key: "advanced_quiz", name: "Quiz nâng cao (nhiều dạng câu hỏi)", category: "Giảng dạy", icon: "QuizOutlined", order: 10 },
  { key: "module_gating", name: "Khóa module theo mật khẩu / lịch", category: "Giảng dạy", icon: "LockClockOutlined", order: 11 },
  { key: "bulk_student_mgmt", name: "Tạo & quản lý tài khoản học viên hàng loạt", category: "Giảng dạy", icon: "GroupAddOutlined", order: 12 },
  { key: "analytics_basic", name: "Thống kê tiến độ cơ bản", category: "Phân tích", icon: "InsightsOutlined", order: 13 },
  { key: "analytics_advanced", name: "Phân tích năng lực học viên nâng cao", category: "Phân tích", icon: "AnalyticsOutlined", order: 14 },
  { key: "export_excel", name: "Xuất kết quả học viên ra Excel / CSV", category: "Xuất dữ liệu", icon: "TableViewOutlined", order: 15 },
  { key: "export_docx_pdf", name: "Xuất nội dung khóa học ra Docx / PDF", category: "Xuất dữ liệu", icon: "PictureAsPdfOutlined", order: 16 },
  { key: "remove_branding", name: "Gỡ thương hiệu / tùy biến giao diện", category: "Thương hiệu", icon: "BrushOutlined", order: 17 },
] as const;

/** Explicit matrix: which feature keys each plan unlocks (Hướng B). */
export const SEED_MATRIX: Record<string, string[]> = {
  free: ["discussions", "create_course", "analytics_basic"],
  premium: [
    "discussions", "create_course", "analytics_basic",
    "ad_free", "offline_download", "certificates", "unlimited_attempts",
    "video_lessons", "rich_editor_math", "advanced_quiz", "module_gating",
    "bulk_student_mgmt", "export_excel",
  ],
  ultra: [
    "discussions", "create_course", "analytics_basic",
    "ad_free", "offline_download", "certificates", "unlimited_attempts",
    "video_lessons", "rich_editor_math", "advanced_quiz", "module_gating",
    "bulk_student_mgmt", "export_excel",
    "priority_support", "unlimited_courses", "analytics_advanced",
    "export_docx_pdf", "remove_branding",
  ],
};
