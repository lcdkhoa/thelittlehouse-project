import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import AssignmentConfigPanel from "./AssignmentConfigPanel";

const flags = vi.hoisted(() => ({ canRubric: true }));
const openUpgrade = vi.fn();
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade }),
}));
// D-219: cổng rubric giải trên tier CHỦ KHOÁ (server dùng
// requireFeatureForTier(ctx.ownerTier, …)), nên component đọc useOwnerFeature —
// mock đúng tầng đó. Ca hai tier LỆCH nhau nằm ở
// AssignmentConfigPanel.owner-gate.test.tsx với provider THẬT: một mock như dưới
// đây làm hai tầng thành một nên không thể bắt được bug ấy.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => flags.canRubric,
}));

let latestT: ReturnType<typeof useTranslation>["t"] | undefined;
function TranslationProbe() {
  latestT = useTranslation().t;
  return null;
}

function renderPanel(props: Partial<Parameters<typeof AssignmentConfigPanel>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <TranslationProbe />
      <AssignmentConfigPanel lessonId="l1" {...props} />
    </SnackbarProvider>,
  );
}

const noAssignmentYet = { success: true, data: null };

beforeEach(() => {
  flags.canRubric = true;
  openUpgrade.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => noAssignmentYet })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("AssignmentConfigPanel", () => {
  function capturePut() {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return { ok: true, json: async () => ({ success: true, data: { ...body } }) };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    return () => {
      const call = fetchMock.mock.calls.find((c) => c[1]?.method === "PUT");
      return call ? JSON.parse(String(call[1]!.body)) : null;
    };
  }

  const req = (name: string) => new RegExp(`^${name}[ *]*$`);

  async function addQuestion(
    u: ReturnType<typeof userEvent.setup>,
    points = 10,
    prompt = "Question prompt",
  ) {
    await u.click(screen.getByRole("button", { name: "Add question" }));
    const prompts = screen.getAllByLabelText(req("Question prompt"));
    fireEvent.change(prompts[prompts.length - 1], { target: { value: prompt } });
    const pointInputs = screen.getAllByLabelText(req("Points"));
    fireEvent.change(pointInputs[pointInputs.length - 1], { target: { value: String(points) } });
  }
  it("đang tải ⇒ chỉ có vòng xoay, không có form mặc định", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    renderPanel();
    expect(screen.getByRole("progressbar", { name: "Loading…" })).toBeInTheDocument();
    expect(screen.queryByText("Max points")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
  });

  it("loads defaults and renders the config form", async () => {
    renderPanel();
    expect(await screen.findByText("Assignment settings")).toBeInTheDocument();
    // The exact field label — the rubric section's hint text also contains
    // the substring "max points", so a /max points/i regex is ambiguous.
    expect(screen.getByText("Max points")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save settings" })).toBeDisabled();
  });

  it("saves changes via PUT /api/lessons/[id]/assignment", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return { ok: true, json: async () => ({ success: true, data: { ...body } }) };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");

    const maxPointsInput = screen.getByDisplayValue("100");
    await u.clear(maxPointsInput);
    await u.type(maxPointsInput, "50");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    await u.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/lessons/l1/assignment",
        expect.objectContaining({ method: "PUT" }),
      );
    });
    expect(await screen.findByText("Assignment settings saved")).toBeInTheDocument();
  });

  it("shows file-size/count fields only when FILE submission type is enabled", async () => {
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");
    expect(screen.queryByText(/max file size/i)).not.toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /file attachments/i }));
    expect(await screen.findByText(/max file size/i)).toBeInTheDocument();
  });

  it("blocks save and shows an error when no submission type is selected", async () => {
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");
    // Deselect the default TEXT type.
    await u.click(screen.getByRole("button", { name: /written text/i }));

    const maxPointsInput = screen.getByDisplayValue("100");
    await u.clear(maxPointsInput);
    await u.type(maxPointsInput, "10");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    await u.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("Pick at least one submission type.")).toBeInTheDocument();
  });

  it("shows a locked rubric CTA and calls openUpgrade when not entitled", async () => {
    flags.canRubric = false;
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");
    const lockBtn = screen.getByRole("button", { name: /upgrade to grade with a rubric/i });
    await u.click(lockBtn);
    expect(openUpgrade).toHaveBeenCalledWith("grading_rubric");
  });

  it("adds a rubric, edits a criterion, and validates the points sum before saving", async () => {
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");

    // MUI's Switch sets role="switch" on its input, not "checkbox".
    await u.click(screen.getByRole("switch", { name: /use a rubric/i }));
    expect(screen.getByPlaceholderText("Criterion title")).toBeInTheDocument();

    // Sum (100 from default criterion) matches maxPoints (100) so save proceeds
    // and hits the PUT endpoint rather than showing the sum-mismatch error.
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return {
          ok: true,
          json: async () => ({ success: true, data: JSON.parse(String(init.body)) }),
        };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);

    await u.type(screen.getByPlaceholderText("Criterion title"), "Clarity");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    await u.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/lessons/l1/assignment",
        expect.objectContaining({ method: "PUT" }),
      );
    });
  });

  it("blocks save with a sum error when rubric criteria don't total the max points", async () => {
    renderPanel();
    await screen.findByText("Assignment settings");
    fireEvent.click(screen.getByRole("switch", { name: /use a rubric/i }));
    fireEvent.click(screen.getByRole("button", { name: "Add criterion" }));
    // The seeded criterion is 100 (= maxPoints); the added one starts at 0. Bump
    // it so the total (150) no longer matches the max points (100).
    const pointFields = screen.getAllByPlaceholderText("Points");
    fireEvent.change(pointFields[pointFields.length - 1], { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    // The alert carries the concrete max (100); the static hint text does not.
    expect(await screen.findByText(/must sum to the max points \(100\)/i)).toBeInTheDocument();
  });

  it("removes a rubric criterion", async () => {
    renderPanel();
    await screen.findByText("Assignment settings");
    fireEvent.click(screen.getByRole("switch", { name: /use a rubric/i }));
    fireEvent.click(screen.getByRole("button", { name: "Add criterion" }));
    expect(screen.getAllByPlaceholderText("Criterion title")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove criterion / })[1]);
    expect(screen.getAllByPlaceholderText("Criterion title")).toHaveLength(1);
  });

  it("toggles the allow-late switch (marks the form dirty)", async () => {
    renderPanel();
    await screen.findByText("Assignment settings");
    const save = screen.getByRole("button", { name: "Save settings" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: /accept work after the due date/i }));
    await waitFor(() => expect(save).toBeEnabled());
  });

  it("bật công tắc lý do sửa gửi askRevisionReason true", async () => {
    const lastPut = capturePut();
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");
    const save = screen.getByRole("button", { name: "Save settings" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: /ask students why they revised/i }));
    await waitFor(() => expect(save).toBeEnabled());
    await u.click(save);
    await waitFor(() => expect(lastPut()).not.toBeNull());
    expect(lastPut().askRevisionReason).toBe(true);
  });

  it("nạp askRevisionReason true từ server thì công tắc đang bật và lưu lại gửi askRevisionReason true", async () => {
    let putBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          putBody = JSON.parse(String(init.body));
          return { ok: true, json: async () => ({ success: true, data: { ...putBody } }) };
        }
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              maxPoints: 100,
              dueAt: null,
              allowLate: true,
              askRevisionReason: true,
              submissionTypes: ["TEXT"],
              maxFileSizeMB: 10,
              maxFiles: 3,
              rubric: null,
              questions: null,
            },
          }),
        };
      }),
    );
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");
    const toggle = screen.getByRole("switch", { name: /ask students why they revised/i });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAttribute("id", "assignment-ask-revision-reason");

    // Thay đổi 1 trường để form dirty và bấm lưu
    const maxPointsInput = screen.getByDisplayValue("100");
    await u.clear(maxPointsInput);
    await u.type(maxPointsInput, "120");

    const save = screen.getByRole("button", { name: "Save settings" });
    await waitFor(() => expect(save).toBeEnabled());
    await u.click(save);

    await waitFor(() => expect(putBody).not.toBeNull());
    expect(putBody!.askRevisionReason).toBe(true);
  });

  describe("Layout and auto-sum maxPoints (D-425)", () => {
    it("renders 3-column grid for Max points / Due date / Late work when no questions", async () => {
      renderPanel();
      await screen.findByText("Assignment settings");
      expect(screen.getByText("Max points")).toBeInTheDocument();
      expect(screen.getByText("Due date & time")).toBeInTheDocument();
      expect(screen.getByText("Late work")).toBeInTheDocument();
    });

    it("auto-sums maxPoints from question points on save", async () => {
      const lastPut = capturePut();
      const u = userEvent.setup();
      renderPanel();
      await screen.findByText("Assignment settings");
      // Thêm 2 câu hỏi, mỗi câu 15 điểm
      await addQuestion(u, 15);
      await addQuestion(u, 15);
      // Input "Max points" biến mất, thay bằng read-only / helper text
      expect(screen.queryByLabelText("Max points")).not.toBeInTheDocument();
      expect(screen.getByText(/Sum of the points of 2 questions/i)).toBeInTheDocument();
      // Bấm Lưu -> payload PUT có maxPoints: 30
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(lastPut()).not.toBeNull());
      expect(lastPut().maxPoints).toBe(30);
    });

    it("blocks save when questions have total 0 points", async () => {
      const lastPut = capturePut();
      const u = userEvent.setup();
      renderPanel();
      await screen.findByText("Assignment settings");
      await addQuestion(u, 0);
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      expect(
        await screen.findByText("The questions' points must add up to more than 0."),
      ).toBeInTheDocument();
      expect(lastPut()).toBeNull();
    });

    it("có câu hỏi ⇒ Tổng điểm là hộp chỉ-đọc cao 40px ghi 'N points'; picker cỡ small", async () => {
      const u = userEvent.setup();
      renderPanel();
      await screen.findByText("Assignment settings");
      await addQuestion(u, 15);
      await addQuestion(u, 15);
      const box = screen.getByTestId("assignment-total-points-box");
      expect(box).toHaveTextContent("30 points");
      expect(getComputedStyle(box).height).toBe("40px");
      expect(getComputedStyle(document.getElementById("assignment-due-at")!).minHeight).toBe(
        "40px",
      );
    });

    it("không câu hỏi ⇒ ô Điểm tối đa cỡ small, picker cỡ small", async () => {
      renderPanel();
      await screen.findByText("Assignment settings");
      const input = screen.getByLabelText(req("Max points"));
      expect(input.closest(".MuiInputBase-root")).toHaveClass("MuiInputBase-sizeSmall");
      expect(getComputedStyle(document.getElementById("assignment-due-at")!).minHeight).toBe(
        "40px",
      );
    });

    it("bài có rubric cũ, thêm câu hỏi rồi Lưu ⇒ payload rubric: null (server cấm có cả hai)", async () => {
      let put: Record<string, unknown> | null = null;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init?: RequestInit) => {
          if (init?.method === "PUT") {
            put = JSON.parse(String(init.body));
            return { ok: true, json: async () => ({ success: true, data: { ...put } }) };
          }
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                maxPoints: 100,
                dueAt: null,
                allowLate: true,
                submissionTypes: ["TEXT"],
                maxFileSizeMB: 10,
                maxFiles: 3,
                rubric: { criteria: [{ title: "Nội dung", maxPoints: 100 }] },
                questions: null,
              },
            }),
          };
        }),
      );
      const u = userEvent.setup();
      renderPanel();
      await screen.findByText("Assignment settings");
      await addQuestion(u, 15);
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(put).not.toBeNull());
      expect(put!.rubric).toBeNull();
      expect(put!.maxPoints).toBe(15);
    });

    it("Review Focus #5: lỗi ở câu 2 khi đang mở câu 1 ⇒ khung soạn chuyển sang câu 2", async () => {
      const u = userEvent.setup();
      renderPanel();
      await screen.findByText("Assignment settings");
      await u.click(screen.getByRole("button", { name: "Add question" }));
      fireEvent.change(screen.getByLabelText(req("Question prompt")), { target: { value: "Một" } });
      fireEvent.change(screen.getByLabelText(req("Points")), { target: { value: "50" } });
      await u.click(screen.getByRole("button", { name: "Add question" }));
      await u.click(screen.getByRole("button", { name: "Choice" }));
      fireEvent.change(screen.getByLabelText(req("Question prompt")), { target: { value: "Hai" } });
      fireEvent.change(screen.getByLabelText(req("Points")), { target: { value: "50" } });
      await u.click(screen.getByRole("button", { name: /Một/ })); // mở lại câu 1
      expect(screen.getByRole("group", { name: "Question 1" })).toBeInTheDocument();
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      expect(await screen.findByText(/^Question 2:/)).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Question 2" })).toBeInTheDocument();
    });
  });

  describe("CHOICE questions (D-420)", () => {
    async function addChoiceQuestion(u: ReturnType<typeof userEvent.setup>) {
      await screen.findByText("Assignment settings");
      await u.click(screen.getByRole("button", { name: "Add question" }));
      await u.click(screen.getByRole("button", { name: "Choice" }));
    }

    it("T-22: switching to Choice creates two options whose remove buttons are locked", async () => {
      const u = userEvent.setup();
      renderPanel();
      await addChoiceQuestion(u);
      expect(screen.getByLabelText(req("Option 1"))).toBeInTheDocument();
      expect(screen.getByLabelText(req("Option 2"))).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove option 1" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Remove option 2" })).toBeDisabled();
    });

    it("T-22: 'Add option' stops at 12", async () => {
      const u = userEvent.setup();
      renderPanel();
      await addChoiceQuestion(u);
      const add = screen.getByRole("button", { name: "Add option" });
      for (let i = 0; i < 10; i++) await u.click(add);
      expect(screen.getByLabelText(req("Option 12"))).toBeInTheDocument();
      expect(add).toBeDisabled();
    });

    it("T-22: saves the options; a blank option blocks the save without a request", async () => {
      const lastPut = capturePut();
      const u = userEvent.setup();
      renderPanel();
      await addChoiceQuestion(u);
      await u.type(screen.getByLabelText(req("Question prompt")), "Hà nên chọn cách nào?");
      const points = screen.getByLabelText(req("Points"));
      await u.clear(points);
      await u.type(points, "100");
      await u.type(screen.getByLabelText(req("Option 1")), "Cách 1");

      await u.click(screen.getByRole("button", { name: "Save settings" }));
      expect(
        await screen.findByText(
          "Question 1: needs at least 2 options, and every option needs text.",
        ),
      ).toBeInTheDocument();
      expect(lastPut()).toBeNull();

      await u.type(screen.getByLabelText(req("Option 2")), "Cách 2");
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(lastPut()).not.toBeNull());
      const q = lastPut().questions[0];
      expect(q.inputKind).toBe("CHOICE");
      expect(q.choice.options.map((o: { text: string }) => o.text)).toEqual(["Cách 1", "Cách 2"]);
      expect(q.choice.multiple).toBe(false);
    });

    it("T-22: switching back to Long writing sends no `choice` (the server would 400)", async () => {
      const lastPut = capturePut();
      const u = userEvent.setup();
      renderPanel();
      await addChoiceQuestion(u);
      await u.type(screen.getByLabelText(req("Question prompt")), "Viết");
      const points = screen.getByLabelText(req("Points"));
      await u.clear(points);
      await u.type(points, "100");
      await u.click(screen.getByRole("button", { name: "Long writing" }));
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(lastPut()).not.toBeNull());
      expect(lastPut().questions[0]).not.toHaveProperty("choice");
    });

    it("T-22: an explanation box with a blank prompt blocks the save", async () => {
      const lastPut = capturePut();
      const u = userEvent.setup();
      renderPanel();
      await addChoiceQuestion(u);
      await u.type(screen.getByLabelText(req("Question prompt")), "P");
      const points = screen.getByLabelText(req("Points"));
      await u.clear(points);
      await u.type(points, "100");
      await u.type(screen.getByLabelText(req("Option 1")), "A");
      await u.type(screen.getByLabelText(req("Option 2")), "B");
      await u.click(screen.getByLabelText("Include an explanation box"));
      await u.clear(screen.getByLabelText(req("Explanation prompt")));
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      expect(
        await screen.findByText("Question 1: the explanation box needs a prompt."),
      ).toBeInTheDocument();
      expect(lastPut()).toBeNull();
    });

    it("review #6: clearing the explanation prompt keeps the limit fields on screen", async () => {
      const u = userEvent.setup();
      renderPanel();
      await addChoiceQuestion(u);
      expect(screen.queryByLabelText(req("Max characters"))).not.toBeInTheDocument();
      await u.click(screen.getByLabelText("Include an explanation box"));
      fireEvent.change(screen.getByLabelText(req("Explanation prompt")), { target: { value: "" } });
      // The box is still on (the toggle says so); hiding its limits mid-edit
      // made four fields vanish while the teacher was typing.
      expect(screen.getByLabelText("Include an explanation box")).toBeChecked();
      expect(screen.getByLabelText(req("Max characters"))).toBeInTheDocument();
    });

    it("review #4: an explanation limit above 10000 blocks the save without a request", async () => {
      const lastPut = capturePut();
      const u = userEvent.setup();
      renderPanel();
      await addChoiceQuestion(u);
      fireEvent.change(screen.getByLabelText(req("Question prompt")), { target: { value: "P" } });
      fireEvent.change(screen.getByLabelText(req("Points")), { target: { value: "100" } });
      fireEvent.change(screen.getByLabelText(req("Option 1")), { target: { value: "A" } });
      fireEvent.change(screen.getByLabelText(req("Option 2")), { target: { value: "B" } });
      await u.click(screen.getByLabelText("Include an explanation box"));
      fireEvent.change(screen.getByLabelText(req("Max characters")), {
        target: { value: "15000" },
      });
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      expect(
        await screen.findByText(
          "Question 1: the explanation box's character limits cannot exceed 10000.",
        ),
      ).toBeInTheDocument();
      expect(lastPut()).toBeNull();
    });

    // fireEvent.change, not u.type: typing ~10 fields key by key took ~7s alone
    // and passed the 20s timeout under the full suite (review #2 of D-420).
    it("T-22: toggles multiple, sets option description, otherLabel, context, hint, min/max chars and removes 3rd option", async () => {
      const lastPut = capturePut();
      const u = userEvent.setup();
      const set = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
      renderPanel();
      await addChoiceQuestion(u);
      set(screen.getByLabelText(req("Question prompt")), "Câu 1");
      set(screen.getByLabelText(req("Points")), "100");
      set(screen.getByLabelText(req("Option 1")), "A");
      set(screen.getAllByLabelText(/Description/i)[0], "Mô tả A");
      set(screen.getByLabelText(req("Option 2")), "B");

      // Multiple toggle
      await u.click(screen.getByLabelText("Allow multiple selections"));

      // Add 3rd option and remove it
      await u.click(screen.getByRole("button", { name: "Add option" }));
      expect(screen.getByLabelText(req("Option 3"))).toBeInTheDocument();
      await u.click(screen.getByRole("button", { name: "Remove option 3" }));
      expect(screen.queryByLabelText(req("Option 3"))).not.toBeInTheDocument();

      // Context and hint
      set(screen.getByLabelText(/Scenario/i), "Bối cảnh");
      set(screen.getByLabelText(/Hint/i), "Gợi ý");

      // Other toggle and label
      await u.click(screen.getByLabelText('Allow an "other" answer'));
      set(screen.getByLabelText(req('"Other" field label')), "Nhãn khác");

      // Explanation box and min/max chars
      await u.click(screen.getByLabelText("Include an explanation box"));
      set(screen.getByLabelText(req("Min characters")), "5");
      set(screen.getByLabelText(req("Max characters")), "50");

      await u.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(lastPut()).not.toBeNull());
      const q = lastPut().questions[0];
      expect(q.choice.multiple).toBe(true);
      expect(q.choice.options[0].description).toBe("Mô tả A");
      expect(q.choice.allowOther).toBe(true);
      expect(q.choice.otherLabel).toBe("Nhãn khác");
      expect(q.context).toBe("Bối cảnh");
      expect(q.hint).toBe("Gợi ý");
      expect(q.minChars).toBe(5);
      expect(q.maxChars).toBe(50);
    });
  });

  describe("Rubric criterion duplicate names (R3a)", () => {
    function setUpTwoCriteria() {
      fireEvent.click(screen.getByRole("switch", { name: /use a rubric/i }));
      fireEvent.click(screen.getByRole("button", { name: "Add criterion" }));
      return screen.getAllByPlaceholderText("Criterion title");
    }

    it("a. chặn tên tiêu chí trùng trên client, không gửi PUT", async () => {
      const lastPut = capturePut();
      renderPanel();
      await screen.findByText("Assignment settings");
      const titles = setUpTwoCriteria();
      fireEvent.change(titles[0], { target: { value: "Ý" } });
      fireEvent.change(titles[1], { target: { value: " Ý " } });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

      const message = latestT!("errors.rubric.duplicateCriterion");
      await waitFor(() => expect(titles[1]).toHaveAttribute("aria-invalid", "true"));
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(lastPut()).toBeNull();
    });

    it("b. lỗi field từ server gắn đúng ô, không hiện banner chung", async () => {
      const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          return {
            ok: false,
            json: async () => ({
              success: false,
              error: "errors.validation",
              fields: { "rubric.criteria.1.title": "errors.rubric.duplicateCriterion" },
            }),
          };
        }
        return { ok: true, json: async () => noAssignmentYet };
      });
      vi.stubGlobal("fetch", fetchMock);
      renderPanel();
      await screen.findByText("Assignment settings");
      const titles = setUpTwoCriteria();
      fireEvent.change(titles[0], { target: { value: "Ý" } });
      fireEvent.change(titles[1], { target: { value: "Khác" } });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith(
          "/api/lessons/l1/assignment",
          expect.objectContaining({ method: "PUT" }),
        ),
      );

      const translated = latestT!("errors.rubric.duplicateCriterion");
      const expected =
        translated === "errors.rubric.duplicateCriterion"
          ? latestT!("errors.validation")
          : translated;
      await waitFor(() => expect(titles[1]).toHaveAttribute("aria-invalid", "true"));
      expect(screen.getByText(expected)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("c. gõ lại tiêu chí thứ hai xoá lỗi của chính ô đó", async () => {
      const lastPut = capturePut();
      renderPanel();
      await screen.findByText("Assignment settings");
      const titles = setUpTwoCriteria();
      fireEvent.change(titles[0], { target: { value: "Ý" } });
      fireEvent.change(titles[1], { target: { value: " Ý " } });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      const message = latestT!("errors.rubric.duplicateCriterion");
      await waitFor(() => expect(screen.getByText(message)).toBeInTheDocument());

      fireEvent.change(titles[1], { target: { value: "Ý khác" } });
      await waitFor(() => expect(titles[1]).not.toHaveAttribute("aria-invalid", "true"));
      expect(screen.queryByText(message)).not.toBeInTheDocument();
      expect(lastPut()).toBeNull();
    });
  });
  describe("Rubric duplicate-name re-validation (R4a)", () => {
    function setUpTwoCriteria() {
      fireEvent.click(screen.getByRole("switch", { name: /use a rubric/i }));
      fireEvent.click(screen.getByRole("button", { name: "Add criterion" }));
      return screen.getAllByPlaceholderText("Criterion title");
    }

    it("a. sửa tiêu chí đầu để hết trùng ⇒ tiêu chí thứ hai hết đỏ", async () => {
      const lastPut = capturePut();
      renderPanel();
      await screen.findByText("Assignment settings");
      const titles = setUpTwoCriteria();
      fireEvent.change(titles[0], { target: { value: "A" } });
      fireEvent.change(titles[1], { target: { value: "A" } });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      const message = latestT!("errors.rubric.duplicateCriterion");
      await waitFor(() => expect(titles[1]).toHaveAttribute("aria-invalid", "true"));
      expect(screen.getByText(message)).toBeInTheDocument();

      fireEvent.change(titles[0], { target: { value: "B" } });
      await waitFor(() => expect(titles[1]).not.toHaveAttribute("aria-invalid", "true"));
      expect(screen.queryByText(message)).not.toBeInTheDocument();
      expect(lastPut()).toBeNull();
    });

    it("b. gõ vào ô đang đỏ nhưng vẫn trùng sau trim ⇒ vẫn đỏ", async () => {
      renderPanel();
      await screen.findByText("Assignment settings");
      const titles = setUpTwoCriteria();
      fireEvent.change(titles[0], { target: { value: "A" } });
      fireEvent.change(titles[1], { target: { value: "A" } });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      const message = latestT!("errors.rubric.duplicateCriterion");
      await waitFor(() => expect(titles[1]).toHaveAttribute("aria-invalid", "true"));

      fireEvent.change(titles[1], { target: { value: "A " } });
      await waitFor(() => expect(titles[1]).toHaveAttribute("aria-invalid", "true"));
      expect(screen.getByText(message)).toBeInTheDocument();
    });

    it("c. hai tiêu đề rỗng không bị báo trùng", async () => {
      const lastPut = capturePut();
      renderPanel();
      await screen.findByText("Assignment settings");
      const titles = setUpTwoCriteria();
      const message = latestT!("errors.rubric.duplicateCriterion");
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(lastPut()).not.toBeNull());
      expect(screen.queryByText(message)).not.toBeInTheDocument();
      titles.forEach((title) => expect(title).not.toHaveAttribute("aria-invalid", "true"));
    });

    it("d. sau khi lưu thành công, không còn ô tiêu chí nào đỏ", async () => {
      let putCount = 0;
      const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          putCount += 1;
          if (putCount === 1) {
            return {
              ok: false,
              json: async () => ({
                success: false,
                error: "errors.validation",
                fields: { "rubric.criteria.1.title": "errors.validation" },
              }),
            };
          }
          return {
            ok: true,
            json: async () => ({ success: true, data: JSON.parse(String(init.body)) }),
          };
        }
        return { ok: true, json: async () => noAssignmentYet };
      });
      vi.stubGlobal("fetch", fetchMock);
      renderPanel();
      await screen.findByText("Assignment settings");
      const titles = setUpTwoCriteria();
      fireEvent.change(titles[0], { target: { value: "A" } });
      fireEvent.change(titles[1], { target: { value: "B" } });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      const message = latestT!("errors.validation");
      await waitFor(() => expect(titles[1]).toHaveAttribute("aria-invalid", "true"));
      expect(screen.getByText(message)).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(putCount).toBe(2));
      await waitFor(() => expect(screen.queryByText(message)).not.toBeInTheDocument());
      titles.forEach((title) => expect(title).not.toHaveAttribute("aria-invalid", "true"));
    });

    it("calls onSaved once on successful PUT and does not call onSaved on failed PUT", async () => {
      const onSaved = vi.fn();
      let putOk = false;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init?: RequestInit) => {
          if (init?.method === "PUT") {
            if (!putOk) {
              return {
                ok: false,
                json: async () => ({ success: false, error: "save failed" }),
              };
            }
            const body = JSON.parse(String(init.body));
            return { ok: true, json: async () => ({ success: true, data: { ...body } }) };
          }
          return { ok: true, json: async () => noAssignmentYet };
        }),
      );

      renderPanel({ courseId: "c1", onSaved });
      await screen.findByText("Assignment settings");
      fireEvent.change(screen.getByLabelText(/max points/i), { target: { value: "50" } });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
      );

      // Failed PUT -> onSaved not called
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(screen.getByText("save failed")).toBeInTheDocument());
      expect(onSaved).not.toHaveBeenCalled();

      // Successful PUT -> onSaved called once
      putOk = true;
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    });
  });
});
