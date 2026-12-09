"use client";

import { Box } from "@mui/material";
import Link from "next/link";
import React from "react";
import ModernButton from "@/components/ModernButton";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPageHeader, { type Crumb } from "@/components/ModernPageHeader";
import { GraduationCapIcon } from "@/components/icons";
import { subjectIcon } from "@/components/icons/subjectIcons";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { computeCourseProgress } from "@/utils/course-progress";
import CourseCard, { type ClientCourse } from "./CourseCard";

/**
 * Shell dùng chung cho các bề mặt duyệt đã thu hẹp: trang môn và trang cấp học.
 * Hai trang ấy chỉ khác nhau ba thứ — vị từ lọc (ở server), phần đầu trang, và
 * câu empty state — nên chúng chia nhau đúng component này thay vì thành hai bản
 * sao gần-giống của `CoursesIndexClient`.
 *
 * Bộ sưu tập RỖNG vẫn dựng đủ trang (tiêu đề + empty state gọi đúng tên) chứ
 * KHÔNG 404: đó là toàn bộ lý do mega-menu được phép hiện môn chưa có khoá nào.
 *
 * Giữ shell 1600px của catalog (ngoại lệ owner đã duyệt, xem `CoursesIndexClient`)
 * để lưới thẻ khớp bề rộng với `/courses`; cố ý KHÔNG dùng `ModernPageContainer`.
 */
export interface BrowseCollectionClientProps {
  /** Nhãn mono nhỏ trên tiêu đề — tên nhóm lĩnh vực, hoặc "Theo cấp học". */
  eyebrow: string;
  title: string;
  emptyDescription: string;
  /** Slug môn để tra icon; bỏ trống ở trang cấp học (cấp học không có icon riêng). */
  iconSlug?: string | null;
  /** `Category.icon` đã lưu; null = mặc định theo slug (D-362). */
  iconKey?: string | null;
  courses: ClientCourse[];
  completedLessonIds: string[];
  favoritedCourseIds: string[];
  isSignedIn: boolean;
}

export default function BrowseCollectionClient({
  eyebrow,
  title,
  emptyDescription,
  iconSlug = null,
  iconKey = null,
  courses,
  completedLessonIds,
  favoritedCourseIds,
  isSignedIn,
}: BrowseCollectionClientProps) {
  const { t } = useTranslation();
  // Bộ icon theo môn (D-362) là tính năng có phí. Bề mặt catalog không có chủ
  // khoá học nào để giải cổng ⇒ giải trên tier của CHÍNH người đang xem, giống
  // `CoursesIndexClient` và `HeaderExploreMenu`.
  const { allowed: showSubjectIcons } = useFeature(FEATURES.SUBJECT_ICON_PACK);

  const completedSet = React.useMemo(() => new Set(completedLessonIds), [completedLessonIds]);
  const favoritedSet = React.useMemo(() => new Set(favoritedCourseIds), [favoritedCourseIds]);
  const levelLabel = (lvl: string) => t(`courses.index.levels.${lvl}`);

  const crumbs: Crumb[] = [{ label: t("courses.index.title"), href: "/courses" }, { label: title }];

  const Icon = showSubjectIcons && iconSlug ? subjectIcon(iconSlug, iconKey) : null;

  return (
    <Box sx={{ maxWidth: 1600, mx: "auto", px: { xs: 2, md: 6 }, py: 4 }}>
      {/* Icon đi qua prop `icon` của ModernPageHeader (đứng cạnh tiêu đề), KHÔNG qua
          slot `action`: slot ấy dành cho hành động chính và nằm sát mép phải,
          nên ở shell 1600px nó đẩy icon ra xa tiêu đề ~1200px và đọc thành một
          hình lạc chỗ chứ không phải huy hiệu của môn. */}
      <ModernPageHeader
        breadcrumbs={crumbs}
        eyebrow={eyebrow}
        title={title}
        subtitle={t("courses.index.groupCount", { n: courses.length })}
        icon={
          Icon ? (
            <Icon size={30} data-testid="browse-subject-icon" sx={{ color: "primary.main" }} />
          ) : undefined
        }
      />

      {courses.length === 0 ? (
        <ModernEmptyState
          icon={<GraduationCapIcon size={32} />}
          description={emptyDescription}
          action={
            <ModernButton component={Link} href="/courses" buttonVariant="secondary">
              {t("courses.browse.browseAll")}
            </ModernButton>
          }
        />
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 3.5,
            gridTemplateColumns: {
              xs: "1fr",
              sm: "1fr 1fr",
              md: "1fr 1fr 1fr",
              lg: "1fr 1fr 1fr 1fr",
            },
          }}
        >
          {courses.map((course) => (
            <Box key={course.id}>
              <CourseCard
                course={course}
                progress={computeCourseProgress(course.modules, completedSet)}
                levelLabel={levelLabel}
                favorited={favoritedSet.has(course.id)}
                canFavorite={isSignedIn}
              />
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
