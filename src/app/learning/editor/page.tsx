import { Suspense } from "react";
import type { Metadata } from "next";
import LearningMdxEditor from "../components/LearningMdxEditor";

// ─── Metadata ─────────────────────────────────────────────────────────────────
export const metadata: Metadata = {
  title: "MDX Editor — Learning | MayGuy 135",
  description: "Create and edit Learning articles in MDX format",
  // Prevent search engines from indexing the editor
  robots: { index: false, follow: false },
};

// ─── Page ─────────────────────────────────────────────────────────────────────

/**
 * /learning/editor — MDX Editor page for the Learning section.
 *
 * Currently open for local development (no auth guard).
 * TODO: wrap with auth middleware or role check before deploying to production.
 */
export default function LearningEditorPage() {
  return (
    <Suspense
      fallback={
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
          Loading Editor...
        </div>
      }
    >
      <LearningMdxEditor mode="edit" />
    </Suspense>
  );
}
