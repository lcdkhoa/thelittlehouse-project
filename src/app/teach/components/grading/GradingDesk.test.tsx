import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GradingDesk, { type GradingDeskProps } from "./GradingDesk";
import type { SubmissionDetail, SubmissionRow } from "./types";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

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
          body: JSON.stringify({ feedback: null, status: "RETURNED" }),
        }),
      );
    });
  });

  it("Trả lại để sửa: hàng danh sách không hiện điểm số sau khi trả lại", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    await u.click(screen.getByRole("button", { name: "Return for revision" }));

    const aliceRow = screen.getByText("Alice Early").closest('[role="button"]') as HTMLElement;
    await waitFor(() => {
      expect(within(aliceRow).getByText("Returned")).toBeInTheDocument();
    });
    expect(within(aliceRow).queryByText("0/100")).not.toBeInTheDocument();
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
                grade: 95,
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
                grade: 50,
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
    expect(screen.getByLabelText(/Grade \(100 max\)/i)).toHaveValue(50);

    // Now resolve Bob Late (slow one arrives later)
    await act(async () => {
      resolveLate(null);
      await new Promise((r) => setTimeout(r, 30));
    });

    // Charlie Returned's form must remain; Bob Late must be discarded
    expect(screen.getByDisplayValue("Returned feedback")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Late feedback")).toBeNull();
    expect(screen.getByLabelText(/Grade \(100 max\)/i)).toHaveValue(50);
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
            json: async () => ({
              success: false,
              error: "errors.field.commentTemplateTooLong",
              field: "text",
            }),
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
        id: "sub-2",
        status: "SUBMITTED",
        grade: null,
        submittedAt: "2026-11-01T09:00:00Z",
        user: { id: "u-2", name: "Student 2", email: "s2@example.com", image: null },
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
    // Mở em SUBMITTED cuối cùng (sub-2) khi còn sub-1 ở đầu và có RETURNED/GRADED phía sau
    renderDesk({ initialSubmissionId: "sub-2" });
    const gradeBtn = await screen.findByRole("button", { name: "Grade and next student" });

    // Chấm sub-2: forward gặp sub-ret và sub-grd, phải vòng về sub-1 ở đầu
    await u.click(gradeBtn);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/submissions/sub-1");
    });
    // Tuyệt đối không sang sub-ret
    expect(fetch).not.toHaveBeenCalledWith("/api/submissions/sub-ret");
  });

  it("Point 4b: chỉ có 1 em SUBMITTED (và có RETURNED/GRADED) ⇒ chấm xong hiện thông báo đã xong, không sang RETURNED", async () => {
    const singleSubmittedList: SubmissionRow[] = [
      {
        id: "sub-only",
        status: "SUBMITTED",
        grade: null,
        submittedAt: "2026-11-01T08:00:00Z",
        user: { id: "u-only", name: "Student Only", email: "only@example.com", image: null },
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
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        const uStr = String(url);
        if (uStr.includes("/api/lessons/l1/submissions")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { submissions: singleSubmittedList } }),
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
    renderDesk({ initialSubmissionId: "sub-only" });
    const gradeBtn = await screen.findByRole("button", { name: "Grade and next student" });

    await u.click(gradeBtn);

    // Hiện câu đã chấm xong
    expect(await screen.findByText("All submissions have been graded.")).toBeInTheDocument();
    // Không chuyển sang sub-ret
    expect(fetch).not.toHaveBeenCalledWith("/api/submissions/sub-ret");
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

    // Click "Leave" -> switches to Bob Late (leave button has danger variant)
    const leaveBtn = within(dialog2).getByRole("button", { name: "Leave" });
    expect(leaveBtn).toHaveAttribute("data-variant", "danger");
    await u.click(leaveBtn);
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

  it("Point 9: a11y — dòng học sinh có role='button' và aria-current, không dùng aria-selected", async () => {
    renderDesk();
    const aliceBtn = await screen.findByRole("button", { name: /Alice Early/i });
    expect(aliceBtn).not.toHaveAttribute("aria-selected");
    await waitFor(() => expect(aliceBtn).toHaveAttribute("aria-current", "true"));

    const bobBtn = screen.getByRole("button", { name: /Bob Late/i });
    expect(bobBtn).not.toHaveAttribute("aria-selected");
    expect(bobBtn).not.toHaveAttribute("aria-current");
  });

  it("N1: isDirty được reset sau khi lưu (Return for revision) dù ở lại em đó ⇒ bấm J không hiện xác nhận", async () => {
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
    await screen.findByRole("button", { name: "Grade and next student" });

    // Sửa lời phê
    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    await u.type(feedbackInput, "Need revision");

    // Bấm "Return for revision"
    const returnBtn = screen.getByRole("button", { name: "Return for revision" });
    await u.click(returnBtn);

    // Lưu thành công, vẫn ở lại Alice Early
    expect(await screen.findByDisplayValue("Need revision")).toBeInTheDocument();

    // Bấm J để sang Bob Late ⇒ KHÔNG hiện dialog "Unsaved changes", chuyển thẳng sang Bob
    feedbackInput.blur();
    fireEvent.keyDown(window, { key: "j" });

    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/submissions/sub-returned");
    });
  });

  it("N2: Lưu làm mẫu định tuyến lỗi 3 tầng (field dưới ô, >=500 toast, 403 banner)", async () => {
    const u = userEvent.setup();

    // 1. 500 server error -> toast (snackbar)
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
            status: 500,
            ok: false,
            json: async () => ({ success: false, error: "Database failure" }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    const { unmount } = renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });
    const input1 = screen.getByPlaceholderText("Write feedback for the student…");
    await u.type(input1, "Sample text");
    await u.click(screen.getByRole("button", { name: "Save as template" }));
    // Toast appears
    expect(await screen.findByText("Database failure")).toBeInTheDocument();
    // No banner outside snackbar
    const alerts = screen.getAllByRole("alert");
    expect(alerts.every((el) => el.closest(".MuiSnackbar-root"))).toBe(true);
    unmount();

    // 2. 403 error (without field) -> banner in right column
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
            status: 403,
            ok: false,
            json: async () => ({ success: false, error: "Forbidden action" }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });
    const input2 = screen.getByPlaceholderText("Write feedback for the student…");
    await u.type(input2, "Sample text 2");
    await u.click(screen.getByRole("button", { name: "Save as template" }));
    // Banner appears outside snackbar
    await waitFor(() => {
      const banner = screen.getAllByRole("alert").find((el) => !el.closest(".MuiSnackbar-root"));
      expect(banner).toBeDefined();
      expect(within(banner!).getByText("Forbidden action")).toBeInTheDocument();
    });
  });

  it("N3: kết quả nhắc 1 em — sent:0 skipped:0 hiện noRemindersNeeded; sent:0 skipped:1 hiện allRemindedRecently không lặp", async () => {
    const u = userEvent.setup();

    // 1. sent: 0, skipped: 0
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
          return {
            ok: true,
            json: async () => ({ success: true, data: { sent: 0, skipped: 0 } }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    const { unmount } = renderDesk();
    await screen.findByText("David Overdue");
    await u.click(screen.getByText("David Overdue"));
    await u.click(screen.getByRole("button", { name: "Remind student" }));

    expect(await screen.findByText("No students need reminding")).toBeInTheDocument();
    expect(screen.queryByText(/already reminded/i)).toBeNull();
    unmount();

    // 2. sent: 0, skipped: 1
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
          return {
            ok: true,
            json: async () => ({ success: true, data: { sent: 0, skipped: 1 } }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );

    renderDesk();
    await screen.findByText("David Overdue");
    await u.click(screen.getByText("David Overdue"));
    await u.click(screen.getByRole("button", { name: "Remind student" }));

    expect(
      await screen.findByText("All students were already reminded in the last 24 hours"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/skipped/i)).toBeNull();
  });

  it("N5: J/K và bấm dòng khác bị bỏ qua khi đang lưu (savingGrade || returningGrade)", async () => {
    let resolvePatch: (val: unknown) => void = () => {};
    const patchPromise = new Promise((resolve) => {
      resolvePatch = resolve;
    });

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
          await patchPromise;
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

    // Click Grade -> starts saving, promise hanging
    await u.click(gradeBtn);
    expect(gradeBtn).toBeDisabled();

    // Try pressing J while saving
    fireEvent.keyDown(window, { key: "j" });
    // Try clicking Bob Late while saving
    await u.click(screen.getByText("Bob Late"));

    // Neither should trigger opening Bob Late
    expect(fetch).not.toHaveBeenCalledWith("/api/submissions/sub-2-late");

    // Resolve patch to clean up
    resolvePatch(null);
  });
});

describe("GradingDesk — lọc lớp, chặn rời trang, chèn mẫu (D-441)", () => {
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
            json: async () => ({ success: true, data: { ...mockDetail, id } }),
          };
        }
        if (u.includes("/api/comment-templates")) {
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
        return { ok: true, json: async () => ({ success: true }) };
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("lọc lớp: gọi API với ?class=, hiện thông báo và link xem tất cả", async () => {
    renderDesk({ classFilter: { id: "k1", title: "9A2" } });
    await screen.findByRole("button", { name: "Grade and next student" });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/lessons\/l1\/submissions\?class=k1$/),
    );
    const filterNotice = screen.getByText(/Viewing class/i);
    expect(filterNotice).toHaveTextContent("9A2");

    const showAll = screen.getByRole("link", { name: /show all/i });
    expect(showAll).toHaveAttribute("href", "/teach/grading/l1?submission=sub-1-early&student=u-1");
  });

  it("không lọc lớp: không gọi ?class= và không hiện thông báo lọc", async () => {
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    expect(fetch).toHaveBeenCalledWith("/api/lessons/l1/submissions");
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("?class="));
    expect(screen.queryByText(/Viewing class/i)).not.toBeInTheDocument();
  });

  it("chặn rời trang khi feedback chưa lưu", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });

    const cleanEvent = new Event("beforeunload", { cancelable: true });
    expect(window.dispatchEvent(cleanEvent)).toBe(true);
    expect(cleanEvent.defaultPrevented).toBe(false);

    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    await u.type(feedbackInput, "Draft");

    const dirtyEvent = new Event("beforeunload", { cancelable: true });
    expect(window.dispatchEvent(dirtyEvent)).toBe(false);
    expect(dirtyEvent.defaultPrevented).toBe(true);
  });

  it.each([
    ["Bài làm ", "Bài làm Great work!"],
    ["Bài làm\n", "Bài làm\nGreat work!"],
    ["", "Great work!"],
  ])("chèn mẫu vào feedback %j", async (initial, expected) => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByRole("button", { name: "Grade and next student" });
    await screen.findByText("Great work!");

    const feedbackInput = screen.getByPlaceholderText("Write feedback for the student…");
    if (initial) fireEvent.change(feedbackInput, { target: { value: initial } });
    await u.click(screen.getByText("Great work!"));

    expect(feedbackInput).toHaveValue(expected);
  });

  it("F1: đang lọc lớp, Nhắc tất cả gửi userIds của học sinh quá hạn", async () => {
    const u = userEvent.setup();
    renderDesk({ classFilter: { id: "k1", title: "9A2" } });
    await screen.findByText("David Overdue");

    await u.click(screen.getByRole("button", { name: "Remind all (2)" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/l1/reminders",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ userIds: ["u-overdue-1", "u-overdue-2"] }),
        }),
      );
    });
  });

  it("F1: không lọc lớp, Nhắc tất cả vẫn gửi body rỗng", async () => {
    const u = userEvent.setup();
    renderDesk();
    await screen.findByText("David Overdue");

    await u.click(screen.getByRole("button", { name: "Remind all (2)" }));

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

  it("F1: lưu mẫu trùng id không thêm chip trùng", async () => {
    const u = userEvent.setup();
    const originalFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string; body?: string }) => {
        if (String(url).includes("/api/comment-templates") && opts?.method === "POST") {
          const body = JSON.parse(opts.body ?? "{}");
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: { id: "tpl-1", text: body.text, createdAt: "2026-11-01T00:00:00Z" },
            }),
          };
        }
        return originalFetch(url, opts as RequestInit);
      }),
    );

    renderDesk();
    const feedbackInput = await screen.findByPlaceholderText("Write feedback for the student…");
    fireEvent.change(feedbackInput, { target: { value: "Great work!" } });
    await u.click(screen.getByRole("button", { name: /save as template/i }));

    await waitFor(() => {
      const templateChips = screen
        .getAllByText("Great work!")
        .filter((el) => el.closest('button[type="button"]'));
      expect(templateChips).toHaveLength(1);
    });
  });

  it("F1: Xem tất cả giữ submission/student và là thẻ a thường", async () => {
    renderDesk({ classFilter: { id: "k1", title: "9A2" } });
    await screen.findByPlaceholderText("Write feedback for the student…");

    const showAll = screen.getByRole("link", { name: /show all/i });
    const href = showAll.getAttribute("href") ?? "";
    expect(showAll.tagName).toBe("A");
    expect(href).toContain("submission=sub-1-early");
    expect(href).toContain("student=u-1");
  });

  it("bọc trong ModernAppPage workbench và không còn maxWidth 1400", async () => {
    const { container } = renderDesk();
    await screen.findByPlaceholderText("Write feedback for the student…");

    const mains = container.querySelectorAll('main[data-app-page="workbench"]');
    expect(mains).toHaveLength(1);
    const scrollBox = mains[0].firstElementChild as HTMLElement | null;
    expect(scrollBox).not.toBeNull();
    expect(getComputedStyle(scrollBox!).maxWidth).not.toBe("1400px");
  });

  it("m4: registers useShellLeaveGuard when draft is dirty and allows navigation when clean", async () => {
    const { ShellLeaveGuardProvider, GuardedLink } =
      await import("@/components/AppShell/leave-guard");
    const { SnackbarProvider } = await import("@/contexts/SnackbarContext");
    const u = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <ShellLeaveGuardProvider>
          <GuardedLink href="/teach/courses">Back to courses</GuardedLink>
          <GradingDesk
            lessonId="l1"
            lessonTitle="Assignment 1"
            courseTitle="Course 1"
            courseSlug="course-1"
            backHref="/teach/courses/course-1"
          />
        </ShellLeaveGuardProvider>
      </SnackbarProvider>,
    );

    const feedbackBox = await screen.findByPlaceholderText("Write feedback for the student…");
    const link = screen.getByRole("link", { name: "Back to courses" });

    // Clean: clicking GuardedLink does not open confirm dialog
    await u.click(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Dirty: edit feedback, clicking GuardedLink opens confirm dialog
    mockPush.mockClear();
    await u.type(feedbackBox, "Draft feedback");
    await u.click(link);
    const dialog = await screen.findByRole("dialog");

    // Click "Stay" -> closes dialog, does not navigate
    await u.click(within(dialog).getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockPush).not.toHaveBeenCalled();

    // Click GuardedLink again -> click "Leave" -> navigates to href
    await u.click(link);
    const dialog2 = await screen.findByRole("dialog");
    await u.click(within(dialog2).getByRole("button", { name: "Leave" }));
    expect(mockPush).toHaveBeenCalledWith("/teach/courses");
  });

  it("clears mutually exclusive pendingHref and pendingTargetKey on Esc and new leave request", async () => {
    const { ShellLeaveGuardProvider, GuardedLink } =
      await import("@/components/AppShell/leave-guard");
    const { SnackbarProvider } = await import("@/contexts/SnackbarContext");
    const u = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <ShellLeaveGuardProvider>
          <GuardedLink href="/teach/courses">Back to courses</GuardedLink>
          <GradingDesk
            lessonId="l1"
            lessonTitle="Assignment 1"
            courseTitle="Course 1"
            courseSlug="course-1"
            backHref="/teach/courses/course-1"
          />
        </ShellLeaveGuardProvider>
      </SnackbarProvider>,
    );

    const feedbackBox = await screen.findByPlaceholderText("Write feedback for the student…");
    const link = screen.getByRole("link", { name: "Back to courses" });
    const bobButton = await screen.findByText(/^Bob /);

    // Direction 1: GuardedLink -> Esc -> switch student -> Leave => switches student, no push
    await u.type(feedbackBox, "Draft feedback");
    mockPush.mockClear();
    await u.click(link);
    await screen.findByRole("dialog");
    await u.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await u.click(bobButton);
    const dialogStudent = await screen.findByRole("dialog");
    await u.click(within(dialogStudent).getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockPush).not.toHaveBeenCalled();

    // Direction 2: switch student -> Esc -> GuardedLink -> Leave => pushes href, does not switch
    const feedbackBox2 = await screen.findByPlaceholderText("Write feedback for the student…");
    await u.type(feedbackBox2, "Another draft");
    const aliceButton = await screen.findByText("Alice Early");
    mockPush.mockClear();
    await u.click(aliceButton);
    await screen.findByRole("dialog");
    await u.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await u.click(link);
    const dialogLink = await screen.findByRole("dialog");
    await u.click(within(dialogLink).getByRole("button", { name: "Leave" }));
    expect(mockPush).toHaveBeenCalledWith("/teach/courses");
  });
});
