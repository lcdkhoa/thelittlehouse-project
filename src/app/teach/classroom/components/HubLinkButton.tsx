"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import ModernButton from "@/components/ModernButton";

/**
 * Nút-dẫn-link dùng trong khu quản lý.
 *
 * Tồn tại vì một lý do rất cụ thể: `component={Link}` là một HÀM, mà hàm không đi
 * qua được ranh giới server → client. Một server component truyền
 * `<ModernButton component={Link}>` vào prop của client component sẽ nổ runtime
 * ("Functions cannot be passed directly to Client Components"). Gói phần
 * `component={Link}` vào đây, phía client, thì server chỉ còn truyền chuỗi và
 * React element — cả hai đều tuần tự hoá được.
 */
export default function HubLinkButton({
  href,
  children,
  buttonVariant = "secondary",
  size,
  startIcon,
}: {
  href: string;
  children: ReactNode;
  buttonVariant?: "primary" | "secondary" | "ghost" | "straw";
  size?: "small" | "medium" | "large";
  startIcon?: ReactNode;
}) {
  return (
    <ModernButton
      component={Link}
      href={href}
      buttonVariant={buttonVariant}
      size={size}
      startIcon={startIcon}
    >
      {children}
    </ModernButton>
  );
}
