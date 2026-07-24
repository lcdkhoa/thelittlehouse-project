"use client";

import { usePageTitle } from "@/hooks/usePageTitle";
import { Grid } from "@mui/material";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { HEADER_HEIGHT, isHeaderHidden } from "@/components/Header/visibility";

export default function ClientWrapper({ children }: { children: React.ReactNode }) {
  usePageTitle();
  const pathname = usePathname();
  const [viewportHeight, setViewportHeight] = useState("100vh");

  useEffect(() => {
    const handleResize = () => {
      setViewportHeight(`${window.innerHeight}px`);
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // The header is a fixed overlay (out of flow). Reserve top padding so content
  // starts below it; content then scrolls underneath the transparent bar.
  const headerVisible = !isHeaderHidden(pathname);

  return (
    <Grid
      sx={{
        flex: 1,
        overflow: "auto",
        // scrollbarGutter: "stable",
        flexDirection: "column",
        minHeight: viewportHeight,
        pt: headerVisible ? `${HEADER_HEIGHT}px` : 0,
      }}
    >
      {children}
    </Grid>
  );
}
