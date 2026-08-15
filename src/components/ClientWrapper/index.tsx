"use client";

import { usePageTitle } from "@/hooks/usePageTitle";
import { Box, Grid } from "@mui/material";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import SiteFooter from "@/components/Footer";
import { isFooterHidden } from "@/components/Footer/visibility";
import { HEADER_HEIGHT, isHeaderHidden } from "@/components/Header/visibility";

export default function ClientWrapper({ children }: { children: React.ReactNode }) {
  usePageTitle();
  const pathname = usePathname();
  const [viewportHeight, setViewportHeight] = useState("100vh");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleResize = () => {
      setViewportHeight(`${window.innerHeight}px`);
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Soft navigation reuses this overflow:auto shell — Next.js only resets window
  // scroll, so without an explicit reset the previous scrollTop carries over
  // (e.g. /courses mid-list → /courses/[slug] opens mid-overview).
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  // The header is a fixed overlay (out of flow). Reserve top padding so content
  // starts below it; content then scrolls underneath the transparent bar.
  const headerVisible = !isHeaderHidden(pathname);
  // Chân trang là chrome của app từ D-390, trừ trang học bài + AuthShell +
  // landing (landing tự dựng cái của nó). Vị ngữ nằm ở `Footer/visibility.ts`.
  const footerVisible = !isFooterHidden(pathname);

  return (
    <Grid
      ref={scrollRef}
      sx={{
        // `display: flex` phải khai TƯỜNG MINH: `Grid` không `container` không
        // tự là flex, nên `flexDirection: column` bên dưới vốn không có tác
        // dụng. Cần nó thật để `flex: 1` ở khối nội dung đẩy được chân trang
        // xuống đáy màn hình trên những trang ngắn (đo bằng trình duyệt, không
        // suy).
        display: "flex",
        flex: 1,
        overflow: "auto",
        // scrollbarGutter: "stable",
        flexDirection: "column",
        minHeight: viewportHeight,
        pt: headerVisible ? `${HEADER_HEIGHT}px` : 0,
      }}
    >
      <Box sx={{ flex: "1 0 auto", minWidth: 0 }}>{children}</Box>
      {footerVisible ? <SiteFooter /> : null}
    </Grid>
  );
}
