"use client";

import MDXEditor, { type MdxEditorMode } from "@/components/MdxEditor/MDXEditor";
import { learningPreviewComponents } from "./previewComponents";

/**
 * Client wrapper binding the shared MDX editor to the Learning domain
 * (preview components + endpoints). Keeps the component map on the client so it
 * never crosses the RSC boundary.
 */
export default function LearningMdxEditor({ mode }: { mode: MdxEditorMode }) {
  return (
    <MDXEditor type="learning" mode={mode} previewComponents={learningPreviewComponents} />
  );
}
