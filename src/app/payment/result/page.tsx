"use client";

import { Suspense } from "react";
import { Box, CircularProgress } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import ResultView from "./ResultView";

export default function PaymentResultPage() {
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
      <ResultView />
    </Suspense>
  );
}
