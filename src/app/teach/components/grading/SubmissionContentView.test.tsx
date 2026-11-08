import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import SubmissionContentView from "./SubmissionContentView";
import type { SubmissionDetail } from "./types";
import type { AssignmentQuestion } from "@/lib/assignment-questions";

vi.mock("@/components/BlockEditor/render/renderDoc", () => ({
  isEmptyDoc: (doc: unknown) => !doc,
  renderDoc: (doc: unknown) => (
    <div>
      {typeof doc === "object" && doc !== null && "text" in doc
        ? String((doc as { text: unknown }).text)
        : "rendered content"}
    </div>
  ),
}));

const baseDetail: SubmissionDetail = {
  id: "s1",
  status: "SUBMITTED",
  grade: null,
  submittedAt: "2026-01-01T10:00:00.000Z",
  user: { id: "u1", name: "Jane Doe", email: "jane@example.com", image: null },
  feedback: null,
  rubricScores: null,
  content: { type: "doc", content: [] },
  attachments: [],
};

describe("SubmissionContentView", () => {
  it("renders loading overlay when loading is true", () => {
    renderWithProviders(<SubmissionContentView detail={null} loading />);
    expect(screen.getByText("Loading submission…")).toBeInTheDocument();
  });

  it("renders empty state when detail is null", () => {
    renderWithProviders(<SubmissionContentView detail={null} />);
    expect(screen.getByText("Select a student to view their submission")).toBeInTheDocument();
  });

  it("renders rendered content for document body", () => {
    renderWithProviders(<SubmissionContentView detail={baseDetail} />);
    expect(screen.getByText("rendered content")).toBeInTheDocument();
  });

  it("renders no-text placeholder when content is empty", () => {
    const detail = { ...baseDetail, content: null };
    renderWithProviders(<SubmissionContentView detail={detail} />);
    expect(screen.getByText("The student did not submit any text.")).toBeInTheDocument();
    expect(screen.queryByText("rendered content")).not.toBeInTheDocument();
  });

  it("renders attachments with and without download links", () => {
    const detail: SubmissionDetail = {
      ...baseDetail,
      attachments: [
        {
          key: "k1",
          name: "essay.pdf",
          size: 10240,
          mime: "application/pdf",
          url: "https://r2/download",
        },
        { key: "k2", name: "notes.docx", size: 20480, mime: "application/msword", url: null },
      ],
    };
    renderWithProviders(<SubmissionContentView detail={detail} />);
    expect(screen.getByText("Attachments")).toBeInTheDocument();
    expect(screen.getByText("essay.pdf")).toBeInTheDocument();
    expect(screen.getByText("notes.docx")).toBeInTheDocument();
    expect(screen.getByText("(10.0 KB)")).toBeInTheDocument();
    expect(screen.getByText("(20.0 KB)")).toBeInTheDocument();

    const dlLink = screen.getByLabelText("Download");
    expect(dlLink).toHaveAttribute("href", "https://r2/download");
  });

  it("renders multi-question answers with sample answers and orphan answers", () => {
    const questions: AssignmentQuestion[] = [
      {
        id: "q1",
        prompt: "First question",
        type: "ESSAY",
        maxPoints: 10,
        sample: "Sample answer 1",
      },
    ];
    const detail: SubmissionDetail = {
      ...baseDetail,
      content: {
        answers: {
          q1: { text: "Student answer 1" },
          q_deleted: { text: "Orphan answer" },
        },
      },
    };
    renderWithProviders(<SubmissionContentView detail={detail} questions={questions} />);
    expect(screen.getByText(/First question/)).toBeInTheDocument();
    expect(screen.getByText("Student answer 1")).toBeInTheDocument();
    expect(screen.getByText("Sample answer & explanation")).toBeInTheDocument();
    expect(screen.getByText("Sample answer 1")).toBeInTheDocument();
    expect(screen.getByText("Answer for a deleted question")).toBeInTheDocument();
    expect(screen.getByText("Orphan answer")).toBeInTheDocument();
  });
});
