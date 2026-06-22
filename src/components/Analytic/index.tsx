"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { initGA, logPageView } from "./utils";

export default function Analytic() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    initGA();
  }, []);

  useEffect(() => {
    logPageView();
  }, [pathname, searchParams]);

  return null;
}
