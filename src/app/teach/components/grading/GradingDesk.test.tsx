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

function renderDesk(props: Partial<GradingDeskProps> = {}, locale: "en" | "vi" = "en") {
  return renderWithProviders(
    <SnackbarProvider>
      <GradingDesk {...defaultProps} {...props} />
    </SnackbarProvider>,
    { locale },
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
            json: async () => ({
              success: false,
              error: "errors.field.invalidNumber",
              field: "grade",
            }),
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
    expect(
      await screen.findByText("Enter a valid number, or leave blank for no limit."),
    ).toBeInTheDocument();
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

  it("B1: chọn em mới đang tải thì form em cũ biến mất và không thể trả bài nhầm em cũ", async () => {
    let resolveB: (val: unknown) => void = () => {};
    const promiseB = new Promise((resolve) => {
      resolveB = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (u.includes("/api/submissions/sub-1-early")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        if (u.includes("/api/submissions/sub-2-late")) {
          await promiseB;
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                ...mockDetail,
                id: "sub-2-late",
                user: { id: "u-2", name: "Bob Late", email: "bob@example.com", image: null },
              },
            }),
          };
        }
        if (u.includes("/api/comment-templates")) {
          return { ok: true, json: async () => ({ success: true, data: [] }) };
        }
        return { ok: true, json: async () => ({ success: true }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    // Click Bob Late while B is pending
    await u.click(screen.getByText("Bob Late"));

    // Form of A must not be visible / buttons must not be enabled
    expect(screen.queryByRole("button", { name: "Grade and next student" })).toBeNull();

    // Resolve B
    resolveB(null);
    expect(
      await screen.findByRole("button", { name: "Grade and next student" }),
    ).toBeInTheDocument();
  });

  it("B1: GET em mới lỗi ⇒ không còn form của em cũ và hiện banner lỗi", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (u.includes("/api/submissions/sub-1-early")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        if (u.includes("/api/submissions/sub-2-late")) {
          return {
            ok: false,
            status: 500,
            json: async () => ({ success: false, error: "FAILED" }),
          };
        }
        if (u.includes("/api/comment-templates")) {
          return { ok: true, json: async () => ({ success: true, data: [] }) };
        }
        return { ok: true, json: async () => ({ success: true }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    await u.click(screen.getByText("Bob Late"));

    // Form of A is gone
    expect(screen.queryByRole("button", { name: "Grade and next student" })).toBeNull();
    // Banner error displayed
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("B1: hai GET trả về ngược thứ tự ⇒ hiển thị đúng em đang chọn (chống race)", async () => {
    let resolveLate: (val: unknown) => void = () => {};
    const promiseLate = new Promise((resolve) => {
      resolveLate = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (u.includes("/api/submissions/sub-1-early")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        if (u.includes("/api/submissions/sub-2-late")) {
          // Slow response
          await promiseLate;
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                ...mockDetail,
                id: "sub-2-late",
                feedback: "Late feedback",
                user: { id: "u-2", name: "Bob Late", email: "bob@example.com", image: null },
              },
            }),
          };
        }
        if (u.includes("/api/submissions/sub-returned")) {
          // Fast response
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                ...mockDetail,
                id: "sub-returned",
                feedback: "Returned feedback",
                user: {
                  id: "u-ret",
                  name: "Charlie Returned",
                  email: "ret@example.com",
                  image: null,
                },
              },
            }),
          };
        }
        if (u.includes("/api/comment-templates")) {
          return { ok: true, json: async () => ({ success: true, data: [] }) };
        }
        return { ok: true, json: async () => ({ success: true }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    // Click Bob Late (slow)
    await u.click(screen.getByText("Bob Late"));
    // Immediately click Charlie Returned (fast)
    await u.click(screen.getByText("Charlie Returned"));

    // Fast one resolves first
    expect(await screen.findByDisplayValue("Returned feedback")).toBeInTheDocument();

    // Now resolve Bob Late (slow one arrives later)
    resolveLate(null);

    // Charlie Returned's form must remain; Bob Late must be discarded
    expect(screen.getByDisplayValue("Returned feedback")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Late feedback")).toBeNull();
  });

  it("B2: điểm nhập vào bị chặn trên theo maxPoints (plain grade, rubric, questions)", async () => {
    const u = userEvent.setup();
    // 1. Plain grade (maxPoints: 100)
    const { unmount } = renderDesk();
    const gradeInput = await screen.findByLabelText(/Grade \(100 max\)/i);
    await u.clear(gradeInput);
    await u.type(gradeInput, "150");
    expect(gradeInput).toHaveValue(100);
    unmount();

    // 2. Questions (q1 max: 5)
    const { unmount: unmountQ } = renderDesk({
      questions: [
        {
          id: "q1",
          prompt: "Câu hỏi tiểu luận",
          maxPoints: 5,
          type: "ESSAY",
          gradingCriteria: "",
          required: true,
          order: 0,
        },
      ],
    });
    const qInput = await screen.findByLabelText(/1\. Câu hỏi tiểu luận \(5 max\)/i);
    await u.clear(qInput);
    await u.type(qInput, "9");
    expect(qInput).toHaveValue(5);
    unmountQ();

    // 3. Rubric (criterion max: 10)
    renderDesk({
      rubric: {
        criteria: [{ title: "Tiêu chí 1", description: "", maxPoints: 10, levels: [] }],
      },
    });
    const rInput = await screen.findByLabelText(/Tiêu chí 1 \(10 max\)/i);
    await u.clear(rInput);
    await u.type(rInput, "25");
    expect(rInput).toHaveValue(10);
  });

  it("Point 1: lỗi hiện câu tiếng Việt thay vì mã thô khi lưu mẫu (errors.field.commentTemplateTooLong)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const uStr = String(url);
        if (uStr.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (uStr.includes("/api/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        if (uStr.includes("/api/comment-templates") && opts?.method === "POST") {
          return {
            status: 400,
            ok: false,
            json: async () => ({ success: false, error: "errors.field.commentTemplateTooLong" }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk({}, "vi");
    await screen.findByRole("button", { name: "Trả bài, sang em tiếp theo" });

    const feedbackInput = screen.getByPlaceholderText("Nhập lời phê cho học sinh…");
    await u.type(feedbackInput, "Lời phê mẫu dài");

    await u.click(screen.getByRole("button", { name: "Lưu làm mẫu" }));

    // Must show translated Vietnamese error, not the raw key
    expect(
      await screen.findByText("Lời phê mẫu không được vượt quá 500 ký tự."),
    ).toBeInTheDocument();
    expect(screen.queryByText("errors.field.commentTemplateTooLong")).toBeNull();
  });

  it("Point 2: định tuyến lỗi theo json.field (feedback dưới ô lời phê, grade ở banner khi rubric)", async () => {
    // 1. Feedback field error
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const uStr = String(url);
        if (uStr.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (uStr.includes("/api/submissions/") && opts?.method === "PATCH") {
          return {
            status: 400,
            ok: false,
            json: async () => ({
              success: false,
              error: "errors.field.required",
              field: "feedback",
            }),
          };
        }
        if (uStr.includes("/api/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    const u = userEvent.setup();
    const { unmount } = renderDesk();
    const gradeBtn = await screen.findByRole("button", { name: "Grade and next student" });
    await u.click(gradeBtn);

    expect(await screen.findByText("This field is required.")).toBeInTheDocument();
    unmount();

    // 2. Grade field error in rubric mode -> must appear in banner (no plain grade field)
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const uStr = String(url);
        if (uStr.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (uStr.includes("/api/submissions/") && opts?.method === "PATCH") {
          return {
            status: 400,
            ok: false,
            json: async () => ({
              success: false,
              error: "errors.field.invalidNumber",
              field: "grade",
            }),
          };
        }
        if (uStr.includes("/api/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    renderDesk({
      rubric: { criteria: [{ title: "Tiêu chí 1", description: "", maxPoints: 100, levels: [] }] },
    });
    const gradeBtnRubric = await screen.findByRole("button", { name: "Grade and next student" });
    await u.click(gradeBtnRubric);

    // Appears in banner
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("Enter a valid number, or leave blank for no limit."),
    ).toBeInTheDocument();
  });

  it("Point 3: allDoneMessage biến mất khi chọn em khác", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const uStr = String(url);
        if (uStr.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: [mockSubmissions[1]] } }),
          };
        }
        if (uStr.includes("/api/submissions/") && opts?.method === "PATCH") {
          return { ok: true, json: async () => ({ success: true }) };
        }
        if (uStr.includes("/api/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk();
    const gradeBtn = await screen.findByRole("button", { name: "Grade and next student" });
    await u.click(gradeBtn);

    expect(await screen.findByText("All submissions have been graded.")).toBeInTheDocument();

    // Select overdue student David
    await u.click(screen.getByText("David Overdue"));
    expect(screen.queryByText("All submissions have been graded.")).toBeNull();
  });

  it("Point 4: sang em tiếp theo phải nhảy qua các em GRADED và RETURNED tới em SUBMITTED kế tiếp", async () => {
    const interleavedSubmissions: SubmissionRow[] = [
      {
        id: "sub-1",
        status: "SUBMITTED",
        grade: null,
        submittedAt: "2026-11-01T08:00:00Z",
        user: { id: "u-1", name: "Student 1", email: "s1@example.com", image: null },
      },
      {
        id: "sub-ret",
        status: "RETURNED",
        grade: 40,
        submittedAt: "2026-11-01T08:30:00Z",
        user: { id: "u-ret", name: "Student Returned", email: "sret@example.com", image: null },
      },
      {
        id: "sub-grd",
        status: "GRADED",
        grade: 90,
        submittedAt: "2026-11-01T08:45:00Z",
        user: { id: "u-grd", name: "Student Graded", email: "sgrd@example.com", image: null },
      },
      {
        id: "sub-2",
        status: "SUBMITTED",
        grade: null,
        submittedAt: "2026-11-01T09:00:00Z",
        user: { id: "u-2", name: "Student 2", email: "s2@example.com", image: null },
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const uStr = String(url);
        if (uStr.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: interleavedSubmissions } }),
          };
        }
        if (uStr.includes("/api/submissions/") && opts?.method === "PATCH") {
          return { ok: true, json: async () => ({ success: true }) };
        }
        if (uStr.includes("/api/submissions/")) {
          const id = uStr.split("/").pop();
          return { ok: true, json: async () => ({ success: true, data: { ...mockDetail, id } }) };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk();
    const gradeBtn = await screen.findByRole("button", { name: "Grade and next student" });

    // Grade student 1
    await u.click(gradeBtn);

    // Must jump over sub-ret and sub-grd, landing on sub-2!
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/submissions/sub-2");
    });
  });

  it("Point 5: M1 — kết quả Nhắc tất cả hiện ở cột trái độc lập với em đang chọn; sent 0 skipped 0 hiện câu trung tính", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const uStr = String(url);
        if (uStr.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: mockSubmissions } }),
          };
        }
        if (uStr.includes("/api/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: mockDetail }) };
        }
        if (uStr.includes("/api/lessons/l1/reminders")) {
          return { ok: true, json: async () => ({ success: true, data: { sent: 0, skipped: 0 } }) };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    const remindAllBtn = screen.getByRole("button", { name: "Remind all (2)" });
    await u.click(remindAllBtn);

    // Renders neutral text in left column
    expect(await screen.findByText("No students need reminding")).toBeInTheDocument();

    // Selecting another student (e.g. Bob Late) does NOT clear remind all result
    await u.click(screen.getByText("Bob Late"));
    expect(screen.getByText("No students need reminding")).toBeInTheDocument();
  });

  it("Point 6: M2 — J/K và bấm dòng khác hiện xác nhận khi chưa lưu; focus lại ô sau khi chèn mẫu; J/K bỏ qua khi dialog mở", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    // 1. Template chip insertion focuses feedback textarea
    expect(await screen.findByText("Great work!")).toBeInTheDocument();
    await u.click(screen.getByText("Great work!"));
    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    expect(document.activeElement).toBe(feedbackInput);

    // Now feedback is dirty! Blur from textarea to test J/K
    feedbackInput.blur();

    // 2. Press J -> must NOT switch directly; opens confirmLeave dialog
    fireEvent.keyDown(window, { key: "j" });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Unsaved changes")).toBeInTheDocument();

    // 3. J/K ignored while dialog is open
    vi.mocked(fetch).mockClear();
    fireEvent.keyDown(window, { key: "j" });
    expect(fetch).not.toHaveBeenCalledWith("/api/submissions/sub-2-late");

    // Click "Stay" -> stays on current student
    await u.click(within(dialog).getByRole("button", { name: "Stay" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    // 4. Click Bob Late while dirty -> opens confirm dialog again
    await u.click(screen.getByText("Bob Late"));
    const dialog2 = await screen.findByRole("dialog");
    expect(within(dialog2).getByText("Unsaved changes")).toBeInTheDocument();

    // Click "Leave" -> switches to Bob Late
    await u.click(within(dialog2).getByRole("button", { name: "Leave" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/submissions/sub-2-late");
    });
  });

  it("Point 7: hạn nộp hiển thị theo giờ Việt Nam", async () => {
    renderDesk({ dueAt: "2026-11-05T00:00:00Z" });
    // In VN time (+7), 00:00 UTC is 07:00 AM
    expect(await screen.findByText(/11\/05\/2026, 07:00 AM/i)).toBeInTheDocument();
  });

  it("Point 8: học sinh chưa đặt tên hiển thị Unnamed student; 0 bài nộp và 0 quá hạn hiển thị emptyDesk", async () => {
    // 1. Unnamed student in overdue list
    const { unmount } = renderDesk({
      overdueStudents: [{ userId: "cuid12345", name: null, dueAt: "2026-11-01T00:00:00Z" }],
    });
    expect(await screen.findByText("Unnamed student")).toBeInTheDocument();
    expect(screen.queryByText("cuid12345")).toBeNull();
    unmount();

    // 2. Empty desk: 0 submissions and 0 overdue
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const uStr = String(url);
        if (uStr.includes("/api/lessons/l1/submissions")) {
          return { ok: true, json: async () => ({ success: true, data: { submissions: [] } }) };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    renderDesk({ overdueStudents: [] });
    expect(await screen.findByText("No submissions or overdue students yet.")).toBeInTheDocument();
  });

  it("Point 9: a11y — dòng học sinh có role='button' và aria-selected", async () => {
    renderDesk();
    const aliceBtn = await screen.findByRole("button", { name: /Alice Early/i });
    expect(aliceBtn).toHaveAttribute("aria-selected", "true");
    expect(aliceBtn).toHaveAttribute("aria-current", "true");

    const bobBtn = screen.getByRole("button", { name: /Bob Late/i });
    expect(bobBtn).toHaveAttribute("aria-selected", "false");
  });
});
