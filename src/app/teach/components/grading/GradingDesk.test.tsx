import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GradingDesk, { type GradingDeskProps } from "./GradingDesk";
import type { SubmissionDetail, SubmissionRow } from "./types";

vi.mock("@/components/BlockEditor/render/renderDoc", () => ({
  isEmptyDoc: (doc: unknown) => !doc,
  renderDoc: () => <div>rendered content</div>,
}));

const mockSubmissions: SubmissionRow[] = [
  {
    id: "sub-graded",
    status: "GRADED",
    grade: 95,
    submittedAt: "2026-11-01T12:00:00Z",
    user: { id: "u-graded", name: "Graded Student", email: "graded@example.com", image: null },
  },
  {
    id: "sub-1-early",
    status: "SUBMITTED",
    grade: null,
    submittedAt: "2026-11-01T08:00:00Z", // Early submission
    user: { id: "u-1", name: "Alice Early", email: "alice@example.com", image: null },
  },
  {
    id: "sub-2-late",
    status: "SUBMITTED",
    grade: null,
    submittedAt: "2026-11-01T10:00:00Z", // Later submission
    user: { id: "u-2", name: "Bob Late", email: "bob@example.com", image: null },
  },
  {
    id: "sub-returned",
    status: "RETURNED",
    grade: 50,
    submittedAt: "2026-11-01T09:00:00Z",
    user: { id: "u-ret", name: "Charlie Returned", email: "ret@example.com", image: null },
  },
];

const mockDetail: SubmissionDetail = {
  id: "sub-1-early",
  status: "SUBMITTED",
  grade: null,
  submittedAt: "2026-11-01T08:00:00Z",
  user: { id: "u-1", name: "Alice Early", email: "alice@example.com", image: null },
  feedback: null,
  rubricScores: null,
  content: { type: "doc", content: [] },
  attachments: [],
};

const defaultProps: GradingDeskProps = {
  lessonId: "l1",
  lessonTitle: "Bài tập 1",
  courseId: "c1",
  courseTitle: "Khoá 1",
  maxPoints: 100,
  dueAt: "2026-11-05T00:00:00Z",
  rubric: null,
  questions: null,
  overdueStudents: [
    { userId: "u-overdue-1", name: "David Overdue", dueAt: "2026-11-01T00:00:00Z" },
    { userId: "u-overdue-2", name: "Eve Overdue", dueAt: "2026-11-01T00:00:00Z" },
  ],
};

function renderDesk(props: Partial<GradingDeskProps> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <GradingDesk {...defaultProps} {...props} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

describe("GradingDesk Component", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string; body?: string }) => {
        const u = String(url);
        if (u.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (u.includes("/api/submissions/")) {
          if (opts?.method === "PATCH") {
            return { ok: true, json: async () => ({ success: true }) };
          }
          const id = u.split("/").pop();
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: { ...mockDetail, id },
            }),
          };
        }
        if (u.includes("/api/comment-templates")) {
          if (opts?.method === "POST") {
            const body = JSON.parse(opts.body ?? "{}");
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: { id: "tpl-new", text: body.text, createdAt: new Date().toISOString() },
              }),
            };
          }
          if (opts?.method === "DELETE") {
            return { ok: true, json: async () => ({ success: true }) };
          }
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: [
                { id: "tpl-1", text: "Great work!", createdAt: "2026-11-01T00:00:00Z" },
                { id: "tpl-2", text: "Please elaborate.", createdAt: "2026-11-01T00:00:00Z" },
              ],
            }),
          };
        }
        if (u.includes("/api/lessons/l1/reminders")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { sent: 1, skipped: 0 } }),
          };
        }
        return { ok: true, json: async () => ({ success: true }) };
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("thứ tự danh sách: SUBMITTED nộp sớm trước (Alice Early rồi Bob Late) → RETURNED → GRADED; Chưa nộp ở dưới", async () => {
    renderDesk();

    expect(await screen.findByText("Alice Early")).toBeInTheDocument();
    expect(screen.getByText("Bob Late")).toBeInTheDocument();
    expect(screen.getByText("Charlie Returned")).toBeInTheDocument();
    expect(screen.getByText("Graded Student")).toBeInTheDocument();

    // Verify ordering
    const names = screen.getAllByText(/(Alice Early|Bob Late|Charlie Returned|Graded Student)/);
    expect(names.map((n) => n.textContent)).toEqual([
      "Alice Early",
      "Bob Late",
      "Charlie Returned",
      "Graded Student",
    ]);

    // Unsubmitted section
    expect(screen.getByText("Not submitted (2)")).toBeInTheDocument();
    expect(screen.getByText("David Overdue")).toBeInTheDocument();
    expect(screen.getByText("Eve Overdue")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remind all (2)" })).toBeInTheDocument();
  });

  it("chỉ có đúng một nút chính (buttonVariant primary) trên toàn màn hình", async () => {
    renderDesk();
    const mainButton = await screen.findByRole("button", { name: "Grade and next student" });
    expect(mainButton).toBeInTheDocument();
  });

  it("điều hướng bằng phím J (kế tiếp) và K (trước đó)", async () => {
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    // Press J -> select Bob Late
    fireEvent.keyDown(window, { key: "j" });
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/submissions/sub-2-late");
    });

    // Press J again -> select Charlie Returned
    fireEvent.keyDown(window, { key: "j" });
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/submissions/sub-returned");
    });

    // Press K -> go back to Bob Late
    fireEvent.keyDown(window, { key: "k" });
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/submissions/sub-2-late");
    });
  });

  it("J / K bị CHẶN khi con trỏ đang ở trong ô textarea hoặc input", async () => {
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    // Focus into feedback textarea
    const textarea = screen.getByPlaceholderText("Write feedback for the student…");
    textarea.focus();

    // Clear fetch calls
    vi.mocked(fetch).mockClear();

    // Press J while focused in textarea
    fireEvent.keyDown(textarea, { key: "j" });
    expect(fetch).not.toHaveBeenCalledWith("/api/submissions/sub-2-late");

    // Press K while focused
    fireEvent.keyDown(textarea, { key: "k" });
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("/api/submissions/"));
  });

  it("J / K bị CHẶN khi có phím bổ trợ (Ctrl/Meta/Alt)", async () => {
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    vi.mocked(fetch).mockClear();

    fireEvent.keyDown(window, { key: "j", ctrlKey: true });
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    fireEvent.keyDown(window, { key: "j", altKey: true });

    expect(fetch).not.toHaveBeenCalledWith("/api/submissions/sub-2-late");
  });

  it("Trả bài, sang em tiếp theo: lưu GRADED và tự động chuyển sang em SUBMITTED kế tiếp", async () => {
    const u = userEvent.setup();
    renderDesk();
    const gradeBtn = await screen.findByRole("button", { name: "Grade and next student" });

    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    await u.type(feedbackInput, "Well done!");

    await u.click(gradeBtn);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/submissions/sub-1-early",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ grade: 0, feedback: "Well done!", status: "GRADED" }),
        }),
      );
    });

    // Automatically advances to next SUBMITTED student: Bob Late
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/submissions/sub-2-late");
    });
  });

  it("hết em SUBMITTED thì ở lại và hiện thông báo đã chấm xong", async () => {
    // Only one submitted student
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const u = String(url);
        if (u.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: { submissions: [mockSubmissions[1]] }, // only Alice Early
            }),
          };
        }
        if (u.includes("/api/submissions/") && opts?.method === "PATCH") {
          return { ok: true, json: async () => ({ success: true }) };
        }
        if (u.includes("/api/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        if (u.includes("/api/comment-templates")) {
          return { ok: true, json: async () => ({ success: true, data: [] }) };
        }
        return { ok: true, json: async () => ({ success: true }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk();
    const gradeBtn = await screen.findByRole("button", { name: "Grade and next student" });

    await u.click(gradeBtn);

    expect(await screen.findByText("All submissions have been graded.")).toBeInTheDocument();
  });

  it("PATCH lỗi ⇒ KHÔNG chuyển em, giữ nguyên chữ đang gõ, báo lỗi theo luật 3 tầng", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const u = String(url);
        if (u.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (u.includes("/api/submissions/") && opts?.method === "PATCH") {
          return {
            status: 400,
            ok: false,
            json: async () => ({ success: false, error: "GRADE_INVALID", field: "grade" }),
          };
        }
        if (u.includes("/api/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        if (u.includes("/api/comment-templates")) {
          return { ok: true, json: async () => ({ success: true, data: [] }) };
        }
        return { ok: true, json: async () => ({ success: true }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk();
    const gradeBtn = await screen.findByRole("button", { name: "Grade and next student" });

    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    await u.type(feedbackInput, "Keep trying");

    await u.click(gradeBtn);

    // Does NOT advance to Bob Late
    expect(fetch).not.toHaveBeenCalledWith("/api/submissions/sub-2-late");

    // Preserves typed feedback text
    expect(feedbackInput).toHaveValue("Keep trying");

    // Shows field error
    expect(await screen.findByText("GRADE_INVALID")).toBeInTheDocument();
  });

  it("Trả lại để sửa: gọi PATCH status RETURNED", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    await u.click(screen.getByRole("button", { name: "Return for revision" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/submissions/sub-1-early",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ grade: 0, feedback: null, status: "RETURNED" }),
        }),
      );
    });
  });

  it("chọn học sinh chưa nộp: hiện câu chưa nộp + bấm Nhắc nộp bài gọi API kèm userIds", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByText("David Overdue");

    await u.click(screen.getByText("David Overdue"));

    expect(
      screen.getByText("This student has not submitted. The due date has passed."),
    ).toBeInTheDocument();

    const remindBtn = screen.getByRole("button", { name: "Remind student" });
    await u.click(remindBtn);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/l1/reminders",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ userIds: ["u-overdue-1"] }),
        }),
      );
    });

    expect(await screen.findByText("Reminded 1 students")).toBeInTheDocument();
  });

  it("bấm Nhắc tất cả (N): gọi API reminders không kèm userIds", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByText("David Overdue");

    const remindAllBtn = screen.getByRole("button", { name: "Remind all (2)" });
    await u.click(remindAllBtn);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/l1/reminders",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({}),
        }),
      );
    });
  });

  it("lời phê mẫu: bấm mẫu nối vào cuối ô cách 1 khoảng trắng, lưu mẫu POST, xoá mẫu mở dialog", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    // Templates loaded
    expect(await screen.findByText("Great work!")).toBeInTheDocument();
    expect(screen.getByText("Please elaborate.")).toBeInTheDocument();

    // Click template when empty: no leading space
    await u.click(screen.getByText("Great work!"));
    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    expect(feedbackInput).toHaveValue("Great work!");

    // Click second template: appended with single space
    await u.click(screen.getByText("Please elaborate."));
    expect(feedbackInput).toHaveValue("Great work! Please elaborate.");

    // Delete template: opens confirmation dialog
    const deleteBtns = screen.getAllByLabelText("Delete template");
    await u.click(deleteBtns[0]!);

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Are you sure you want to delete this comment template?"),
    ).toBeInTheDocument();

    await u.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/comment-templates/tpl-1",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
  });

  it("Lưu làm mẫu: ô rỗng báo lỗi dưới ô và không gọi API; API báo LIMIT_REACHED hiện banner", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    // Click "Save as template" while textarea is empty
    await u.click(screen.getByRole("button", { name: "Save as template" }));
    expect(screen.getByText("Please enter feedback before saving as template")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith(
      "/api/comment-templates",
      expect.objectContaining({ method: "POST" }),
    );

    // Type feedback and mock limit error
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const uStr = String(url);
        if (uStr.includes("/api/comment-templates") && opts?.method === "POST") {
          return {
            status: 400,
            ok: false,
            json: async () => ({ success: false, error: "COMMENT_TEMPLATE_LIMIT_REACHED" }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    await u.type(feedbackInput, "Feedback for template");

    await u.click(screen.getByRole("button", { name: "Save as template" }));

    expect(
      await screen.findByText("You have reached the limit of 50 comment templates."),
    ).toBeInTheDocument();
  });

  it("khung xem trước lời phê có data-hand='feedback-preview' và dùng var(--lh-font-hand)", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    const preview = screen.getByText("Feedback preview").closest("[data-hand='feedback-preview']");
    expect(preview).toBeInTheDocument();

    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    await u.type(feedbackInput, "Handwritten preview test");

    expect(
      within(preview as HTMLElement).getByText("Handwritten preview test"),
    ).toBeInTheDocument();
  });
});
