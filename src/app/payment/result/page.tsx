"use client";

import { Suspense } from "react";
import { Box, CircularProgress } from "@mui/material";
import ModernPageContainer from "@/components/ModernPageContainer";
import ResultView from "./ResultView";

export default function PaymentResultPage() {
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
      <ResultView />
    </Suspense>
  );
}
