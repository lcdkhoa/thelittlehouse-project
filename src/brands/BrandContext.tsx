"use client";

// ─── Brand context (D-154) ───────────────────────────────────────────────────
// The active brand for client components: Header logo/name, upsell gating
// (flags.billing), landing selection, and any spot that needs REAL hex values
// (canvas/confetti/stored colors) via `useBrand().ramps` — CSS-only styling
// should keep reading theme.palette.* / var(--lh-*) instead.
//
// brandId is resolved server-side (layout → Providers) so SSR and the first
// client render always agree — no flash, nothing brand-related in localStorage.

import { createContext, useContext, useMemo } from "react";
import { getBrand } from "./registry";
import type { BrandConfig } from "./types";

const BrandContext = createContext<BrandConfig>(getBrand());

export function BrandProvider({
  brandId,
  children,
}: {
  brandId: string;
  children: React.ReactNode;
}) {
  const brand = useMemo(() => getBrand(brandId), [brandId]);
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): BrandConfig {
  return useContext(BrandContext);
}
