"use client";

import { Box, Stack, Typography } from "@mui/material";
import type { MouseEvent } from "react";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";

export interface CourseAuthorBarProps {
  courseTitle: string;
  /** "PUBLIC" | "PRIVATE" | "DRAFT" ... — nhãn lấy từ i18n theo giá trị này. */
  visibility: string;
  activeClassCount: number;
  canPublish: boolean;
  publishing?: boolean;
  onPublish?: () => void;
  onNavigate: (href: string) => void;
  settings: { href: string } | { onClick: () => void };
  previewHref: string;
}

/** Thanh đầu trang của màn soạn khoá học: quay lại, tiêu đề, cài đặt, công khai. */
export default function CourseAuthorBar({
  courseTitle,
  visibility,
  activeClassCount,
  canPublish,
  publishing = false,
  onPublish,
  onNavigate,
  settings,
  previewHref,
}: CourseAuthorBarProps) {
  const { t } = useTranslation();

  const visibilityLabel = t(`teach.visibility.${visibility.toLowerCase()}`);
  const meta =
    activeClassCount > 0
      ? `${visibilityLabel}, ${t("teach.author.activeClasses", { count: activeClassCount })}`
      : visibilityLabel;

  // Điều hướng nội bộ luôn đi qua router của app để không tải lại trang.
  // Giữ hành vi mặc định khi mở tab mới bằng chuột giữa hoặc phím bổ trợ (D-442).
  const handleLink = (href: string) => (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onNavigate(href);
  };

  return (
    <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "center", gap: 2 }}>
      <ModernButton
        buttonVariant="ghost"
        component="a"
        href="/teach/courses"
        onClick={handleLink("/teach/courses")}
      >
        {t("teach.author.backToCourses")}
      </ModernButton>

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="h1" variant="h5" sx={{ wordBreak: "break-word" }}>
          {courseTitle}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {meta}
        </Typography>
      </Box>

      <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        {"href" in settings ? (
          <ModernButton
            buttonVariant="ghost"
            component="a"
            href={settings.href}
            onClick={handleLink(settings.href)}
          >
            {t("teach.author.courseSettings")}
          </ModernButton>
        ) : (
          <ModernButton buttonVariant="ghost" onClick={settings.onClick}>
            {t("teach.author.courseSettings")}
          </ModernButton>
        )}

        <ModernButton
          buttonVariant="secondary"
          component="a"
          href={previewHref}
          target="_blank"
          rel="noopener"
        >
          {t("teach.author.viewAsStudent")}
        </ModernButton>

        {canPublish ? (
          <ModernButton buttonVariant="primary" loading={publishing} onClick={onPublish}>
            {t("teach.author.publishCourse")}
          </ModernButton>
        ) : null}
      </Stack>
    </Stack>
  );
}
