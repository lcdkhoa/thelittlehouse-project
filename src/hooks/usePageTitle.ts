"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { DEFAULT_ROUTE, HOME, SITE_TITLE } from "@/configs/constants";

/**
 * Đặt document.title mặc định cho các route "vỏ" (`/`, `/learning`).
 * Trang chi tiết (`/learning/[slug]`) tự set title qua Next metadata, nên hook
 * này cố tình KHÔNG override chúng.
 */
export const usePageTitle = () => {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === HOME || pathname === DEFAULT_ROUTE) {
      document.title = SITE_TITLE;
    }
  }, [pathname]);
};
