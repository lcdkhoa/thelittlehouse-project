import { Suspense } from "react";
import type { Metadata } from "next";
import LearningMdxEditor from "../components/LearningMdxEditor";

// ─── Metadata ─────────────────────────────────────────────────────────────────
export const metadata: Metadata = {
  title: "New Article",
  description: "Create a new Learning article",
  robots: { index: false, follow: false },
};

// ─── Page ─────────────────────────────────────────────────────────────────────

/**
 * /learning/create — MDX editor in create mode for the Learning section.
 *
 * Currently open (no auth guard). TODO: gate behind auth before production.
 */
export default function LearningCreatePage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            height: "100vh",
          }}
        >
          Loading Editor...
        </div>
      }
    >
      <LearningMdxEditor mode="create" />
    </Suspense>
  );
}
