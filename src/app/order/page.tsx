"use client";

import { Suspense } from "react";
import { Box, CircularProgress } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import OrderView from "./OrderView";

export default function OrderPage() {
  return (
    <Suspense
      fallback={
        <PageContainer tier="reading">
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress />
          </Box>
        </PageContainer>
      }
    >
      <OrderView />
    </Suspense>
  );
}
