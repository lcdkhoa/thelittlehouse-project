"use client";

import { usePageTitle } from "@/hooks/usePageTitle";
import { Grid } from "@mui/material";
import { useEffect, useState } from "react";

export default function ClientWrapper({ children }: { children: React.ReactNode }) {
  usePageTitle();
  const [minHeight, setMinHeight] = useState("100vh");

  useEffect(() => {
    const handleResize = () => {
      setMinHeight(`${window.innerHeight}px`);
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return (
    <Grid
      sx={{
        flex: 1,
        overflow: "auto",
        flexDirection: "column",
        minHeight: `calc(${minHeight} - 64px)`,
      }}
    >
      {children}
    </Grid>
  );
}
