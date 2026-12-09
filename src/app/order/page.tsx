"use client";

import { Suspense } from "react";
import { Box, CircularProgress } from "@mui/material";
import ModernPageContainer from "@/components/ModernPageContainer";
import OrderView from "./OrderView";

export default function OrderPage() {
  return (
    <Suspense
      fallback={
        <ModernPageContainer tier="reading">
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress />
          </Box>
        </ModernPageContainer>
      }
    >
      <OrderView />
    </Suspense>
  );
}
