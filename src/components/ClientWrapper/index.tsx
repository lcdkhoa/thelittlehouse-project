"use client";

import { usePageTitle } from "@/hooks/usePageTitle";
import { Box, Grid } from "@mui/material";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import SiteFooter from "@/components/Footer";
import { isFooterHidden } from "@/components/Footer/visibility";
import { HEADER_HEIGHT, isHeaderHidden } from "@/components/Header/visibility";
import { isPlayerRoute } from "@/lib/player-route";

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
  // Trang học bài TỰ QUẢN chiều cao: `PlayerShell` là `height: 100%` và các
  // rãnh cuộn thật nằm BÊN TRONG nó (ruột bài, cây chương, thanh ghi chú).
  // Vì sao phải tách nhánh: xem chú thích ngay trên khối chứa nội dung bên dưới.
  const selfHeight = isPlayerRoute(pathname);

  return (
    <Grid
      ref={scrollRef}
      // Rãnh cuộn của vỏ app. Có tên để `npm run test:layout` bám vào được —
      // tên class Emotion đổi theo từng lần build nên không dùng làm mốc đo.
      data-testid="app-scroll"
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
      {/* Khối chứa nội dung. Hai chế độ, và KHÔNG chế độ nào dùng được cho cả hai:
          · Trang thường (`flex: 1 0 auto`) — cao theo nội dung rồi mới giãn thêm,
            nên chân trang luôn nằm dưới nội dung và tụt xuống đáy trên trang ngắn
            (D-390).
          · Trang học bài (`flex: 1 1 0%` + `minHeight: 0`) — chiều cao XÁC ĐỊNH,
            đúng bằng lòng rãnh cuộn. `flex-basis: auto` của chế độ trên bắt khối
            này đo theo nội dung; trình duyệt đo nội dung đó với chiều cao bất
            định, nên `height: 100%` của `PlayerShell` giải ra `auto` và mọi
            `overflow: auto` bên trong nó chết theo. Hậu quả đo được trên
            production 16/08/2026: thẻ bài cao 3846px, `lesson-scroll` có
            clientHeight === scrollHeight, cây chương + thanh trên + hai thanh
            ghim đều trôi khỏi màn hình, và bấm "Bài tiếp" mở bài mới ở giữa
            chừng (D-392). */}
      <Box
        sx={
          selfHeight
            ? { flex: "1 1 0%", minWidth: 0, minHeight: 0 }
            : { flex: "1 0 auto", minWidth: 0 }
        }
      >
        {children}
      </Box>
      {footerVisible ? <SiteFooter /> : null}
    </Grid>
  );
}
