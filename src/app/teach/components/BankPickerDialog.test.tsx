import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import BankPickerDialog, { type BankQuestionFull } from "./BankPickerDialog";

const q1: BankQuestionFull = {
  id: "q1",
  prompt: "What is 2 + 2?",
  type: "SINGLE_CHOICE",
  points: 1,
  explanation: null,
  tags: ["math"],
  options: [],
};
const q2: BankQuestionFull = {
  id: "q2",
  prompt: "Name the capital of France.",
  type: "FILL_BLANK",
  points: 1,
  explanation: null,
  tags: [],
  options: [],
};

function renderDialog(props: Partial<Parameters<typeof BankPickerDialog>[0]> = {}) {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  const utils = renderWithProviders(
    <BankPickerDialog open onClose={onClose} onAdd={onAdd} {...props} />,
  );
  return { ...utils, onAdd, onClose };
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [q1, q2], total: 2 } }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("BankPickerDialog", () => {
  it("loads and renders bank questions when opened", async () => {
    renderDialog();
    expect(await screen.findByText("What is 2 + 2?")).toBeInTheDocument();
    expect(screen.getByText("Name the capital of France.")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/bank/questions?"));
  });

  it("does not fetch when closed", () => {
    renderDialog({ open: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows the empty state when the bank has no questions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { items: [], total: 0 } }),
      })),
    );
    renderDialog();
    expect(await screen.findByText("Your bank has no questions yet.")).toBeInTheDocument();
  });

  it("shows an error alert when loading fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ success: false }) })),
    );
    renderDialog();
    expect(await screen.findByText("Could not save the question")).toBeInTheDocument();
  });

  it("blocks adding when nothing is selected", async () => {
    const { onAdd } = renderDialog();
    await screen.findByText("What is 2 + 2?");
    // Label is "Add {count}" (no parens) per i18n's fromBank.add.
    expect(screen.getByRole("button", { name: /^add 0$/i })).toBeDisabled();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("selects questions and confirms, calling onAdd with the full question objects", async () => {
    const u = userEvent.setup();
    const { onAdd, onClose } = renderDialog();
    await screen.findByText("What is 2 + 2?");

    await u.click(screen.getByText("What is 2 + 2?"));
    const addButton = await screen.findByRole("button", { name: /^add 1$/i });
    await u.click(addButton);

    expect(onAdd).toHaveBeenCalledWith([q1]);
    expect(onClose).toHaveBeenCalled();
  });

  it("searches by query text, resetting to page 1", async () => {
    const u = userEvent.setup();
    renderDialog();
    await screen.findByText("What is 2 + 2?");
    await u.type(screen.getByPlaceholderText("Search question text…"), "capital");

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1);
      expect(String(call![0])).toContain("q=capital");
    });
  });

  it("paginates when there is more than one page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { items: [q1], total: 25 } }),
      })),
    );
    const u = userEvent.setup();
    renderDialog();
    await screen.findByText("What is 2 + 2?");
    const pagination = screen.getByRole("navigation");
    await u.click(within(pagination).getByRole("button", { name: "Go to page 2" }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1);
      expect(String(call![0])).toContain("page=2");
    });
  });

  it("áp dụng ModernFilter gửi type CSV và đọc facet tags", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [q1], total: 1, facets: { tags: ["math", "geo"] } },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderDialog();
    await screen.findByText("What is 2 + 2?");

    await u.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    // Facet tags appear after first load.
    expect(await screen.findByRole("button", { name: "math" })).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: /single choice|một lựa chọn/i }));
    await u.click(screen.getByRole("button", { name: /áp dụng|apply/i }));

    await waitFor(() => {
      const last = String(fetchMock.mock.calls.at(-1)?.[0]);
      expect(last).toContain("type=SINGLE_CHOICE");
    });
  });

  it("đổi filter thì reset về trang 1", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [q1], total: 25, facets: { tags: [] } },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderDialog();
    await screen.findByText("What is 2 + 2?");
    await u.click(within(screen.getByRole("navigation")).getByRole("button", { name: "Go to page 2" }));
    await waitFor(() => {
      expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain("page=2");
    });

    await u.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await u.click(screen.getByRole("button", { name: /fill.*blank|điền khuyết/i }));
    await u.click(screen.getByRole("button", { name: /áp dụng|apply/i }));

    await waitFor(() => {
      const last = String(fetchMock.mock.calls.at(-1)?.[0]);
      expect(last).toContain("page=1");
      expect(last).toMatch(/type=FILL_BLANK/);
    });
  });

  it("chọn nhiều thẻ thì gửi tag CSV (facet lấy từ toàn bộ ngân hàng)", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [q1], total: 1, facets: { tags: ["math", "geo"] } },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderDialog();
    await screen.findByText("What is 2 + 2?");

    await u.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await u.click(await screen.findByRole("button", { name: "math" }));
    await u.click(screen.getByRole("button", { name: "geo" }));
    await u.click(screen.getByRole("button", { name: /áp dụng|apply/i }));

    await waitFor(() => {
      // Thứ tự theo lúc bấm; API tách CSV nên "math,geo" = hasSome hai thẻ.
      expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain("tag=math%2Cgeo");
    });
  });

  it("mỗi nhóm lọc là một khối có nhãn cho trình đọc màn hình", async () => {
    const u = userEvent.setup();
    renderDialog();
    await screen.findByText("What is 2 + 2?");
    await u.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));

    const groups = screen.getAllByRole("group");
    expect(groups).toHaveLength(2);
    expect(
      groups
        .map((g) => g.getAttribute("aria-labelledby") || g.getAttribute("aria-label"))
        .every(Boolean),
    ).toBe(true);
  });

  it("Escape đóng popup lọc nhưng giữ dialog mở (Popover lồng Modal)", async () => {
    const u = userEvent.setup();
    const { onClose } = renderDialog();
    await screen.findByText("What is 2 + 2?");

    await u.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    expect(await screen.findByRole("button", { name: /áp dụng|apply/i })).toBeInTheDocument();

    await u.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /áp dụng|apply/i })).toBeNull();
    });
    // Dialog vẫn mở — tiêu đề + danh sách còn đó; onClose của dialog chưa được gọi.
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Escape in the search with text keeps the dialog open", async () => {
    const u = userEvent.setup();
    const { onClose } = renderDialog();
    await screen.findByText("What is 2 + 2?");
    const searchInput = screen.getByRole("searchbox");
    await u.type(searchInput, "math");
    expect(searchInput).toHaveValue("math");

    await u.keyboard("{Escape}");

    expect(searchInput).toHaveValue("");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
  });

  it("Escape when the search is empty closes the dialog", async () => {
    const u = userEvent.setup();
    const { onClose } = renderDialog();
    await screen.findByText("What is 2 + 2?");
    const searchInput = screen.getByRole("searchbox");
    await u.click(searchInput);

    await u.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalled();
  });

  it("going to page 2 shows the second page of items", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const isPage2 = String(url).includes("page=2");
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { items: isPage2 ? [q2] : [q1], total: 25 },
          }),
        };
      }),
    );
    const u = userEvent.setup();
    renderDialog();
    await screen.findByText("What is 2 + 2?");
    const pagination = screen.getByRole("navigation");
    await u.click(within(pagination).getByRole("button", { name: "Go to page 2" }));

    expect(await screen.findByText("Name the capital of France.")).toBeInTheDocument();
  });
});
