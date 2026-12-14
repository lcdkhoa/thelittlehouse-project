import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, waitFor, within } from "../../../../test/render";

vi.mock("@/contexts/EntitlementContext", () => ({
  useLimit: () => 200,
}));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn() }),
}));
// Stub the upload dialog: when open, expose a button that "picks" a new asset B.
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  __esModule: true,
  default: ({
    open,
    onSelect,
  }: {
    open: boolean;
    onSelect: (r: { assetId: string; bunnyVideoId: string; url: string }) => void;
  }) =>
    open ? (
      <button
        type="button"
        onClick={() => onSelect({ assetId: "B", bunnyVideoId: "new", url: "hls:new" })}
      >
        pick-new
      </button>
    ) : null,
}));

import MediaManager from "./MediaManager";

const VIDEO = {
  id: "m1",
  kind: "VIDEO",
  provider: "BUNNY",
  status: "READY",
  bunnyVideoId: "g",
  url: "hls:g",
  providerKey: null,
  name: "Intro clip",
  description: null,
  sizeBytes: 10 * 1024 * 1024,
  durationSec: 125,
  width: null,
  height: null,
  ownerId: "u1",
  courseId: null,
  thumbnailUrl: "thumb:g",
  usedCount: 2,
  usageComplete: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};
const IMAGE = {
  ...VIDEO,
  id: "m2",
  kind: "IMAGE",
  provider: "CLOUDINARY",
  bunnyVideoId: null,
  url: "https://cdn/x.png",
  providerKey: "x",
  name: "Diagram",
  durationSec: null,
  thumbnailUrl: null,
  // Pha B: ảnh CÓ số thật, nhưng chưa soi hết (thân bài học chưa index) ⇒ 0 +
  // chưa-đủ ⇒ nhãn "Không xác định".
  usedCount: 0,
  usageComplete: false,
};

const DETAIL = {
  asset: VIDEO,
  usage: [{ kind: "lesson", lessonId: "l1", lessonTitle: "Lesson One", label: "Lesson One" }],
};

function mockFetch() {
  return vi.fn((input: string, init?: { method?: string }) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("/api/media/assets/m1/replace")) {
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
    }
    if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: DETAIL }) });
    }
    // list
    return Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          assets: [VIDEO, IMAGE],
          total: 2,
          page: 1,
          pageSize: 24,
          usedBytes: 10 * 1024 * 1024,
          trashedCount: 2,
          facets: { courses: [{ id: "c1", title: "Course One" }] },
        },
      }),
    });
  });
}

let fetchMock: ReturnType<typeof mockFetch>;
beforeEach(() => {
  fetchMock = mockFetch();
  vi.stubGlobal("fetch", fetchMock);
});

describe("MediaManager list", () => {
  it("renders both assets with the right usage chips + a storage bar", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.getByText("Diagram")).toBeInTheDocument();
    expect(screen.getByText("2 lesson(s)")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("renders a red trash count badge when trashedCount > 0", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /^Trash/ })).toHaveTextContent("Trash2");
  });

  it("renders a green 0 trash count badge when trashedCount === 0", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            assets: [VIDEO],
            total: 1,
            page: 1,
            pageSize: 24,
            usedBytes: 1024,
            trashedCount: 0,
          },
        }),
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Trash/ })).toHaveTextContent("Trash0"),
    );
  });

  it("the upload button carries an icon", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    const button = screen.getByRole("button", { name: /upload/i });
    expect(button.querySelector("svg")).toBeInTheDocument();
  });
});

describe("MediaManager detail drawer", () => {
  it("opens a row and shows the used-by list", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByText("Lesson One")).toBeInTheDocument());
  });

  it("shows a read-only URL field with a copy button when the asset has a url", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByDisplayValue("hls:g")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("hls:g"));
  });

  it("disables delete for a teacher when the file is in use", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByText("Lesson One")).toBeInTheDocument());
    const del = screen.getByRole("button", { name: "Move to trash" });
    expect(del).toBeDisabled();
    expect(screen.getByText(/used in 2 lesson/i)).toBeInTheDocument();
  });

  it("requires two confirmations before POSTing a replace", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByText("Lesson One")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Replace file" }));
    fireEvent.click(screen.getByText("pick-new")); // MediaSourceDialog stub -> onSelect

    // Dialog 1 (consequences) shown; no replace call yet.
    await waitFor(() => expect(screen.getByText("Continue")).toBeInTheDocument());
    const replaceCalls = () =>
      fetchMock.mock.calls.filter((c) => String(c[0]).includes("/replace")).length;
    expect(replaceCalls()).toBe(0);

    fireEvent.click(screen.getByText("Continue")); // -> dialog 2
    await waitFor(() =>
      expect(screen.getByText(/Are you sure you want to replace/i)).toBeInTheDocument(),
    );
    expect(replaceCalls()).toBe(0);

    // Final confirm (dialog 2's confirm button) POSTs the replace. Both the
    // drawer CTA and this button read "Replace file"; the last one is the dialog.
    const confirmBtns = screen.getAllByRole("button", { name: "Replace file" });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]);
    await waitFor(() => expect(replaceCalls()).toBe(1));
  });

  it("shows a spinner on the replace-confirm button while the POST is in flight", async () => {
    let resolveReplace!: (v: unknown) => void;
    const fm = vi.fn((input: string, init?: { method?: string }) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.includes("/api/media/assets/m1/replace")) {
        return new Promise((resolve) => {
          resolveReplace = () =>
            resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
        });
      }
      if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
        return Promise.resolve({ ok: true, json: async () => ({ success: true, data: DETAIL }) });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            assets: [VIDEO, IMAGE],
            total: 2,
            page: 1,
            pageSize: 24,
            usedBytes: 10 * 1024 * 1024,
            facets: { courses: [{ id: "c1", title: "Course One" }] },
          },
        }),
      });
    });
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByText("Lesson One")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Replace file" }));
    fireEvent.click(screen.getByText("pick-new"));
    await waitFor(() => expect(screen.getByText("Continue")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Continue"));
    await waitFor(() =>
      expect(screen.getByText(/Are you sure you want to replace/i)).toBeInTheDocument(),
    );
    const confirmBtns = screen.getAllByRole("button", { name: "Replace file" });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]);

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveReplace(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });
});

// A media list containing a single not-in-use video, plus its detail endpoint.
function mockFetchFree(over: Record<string, unknown> = {}) {
  const asset = { ...VIDEO, usedCount: 0, ...over };
  return vi.fn((input: string, init?: { method?: string }) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: { asset, usage: [] } }),
      });
    }
    if (url.match(/\/api\/media\/assets\/m1/) && (method === "PATCH" || method === "DELETE")) {
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
    }
    return Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          assets: [asset],
          total: 1,
          page: 1,
          pageSize: 24,
          usedBytes: 0,
          facets: { courses: [{ id: "c1", title: "Course One" }] },
        },
      }),
    });
  });
}

describe("MediaManager metadata + delete", () => {
  it("shows a not-used chip for an unreferenced asset", async () => {
    vi.stubGlobal("fetch", mockFetchFree());
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Not used")).toBeInTheDocument());
  });

  it("PATCHes edited metadata when Save is clicked", async () => {
    const fm = mockFetchFree();
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByDisplayValue("Intro clip")).toBeInTheDocument());
    fireEvent.change(screen.getByDisplayValue("Intro clip"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(
        fm.mock.calls.some(
          (c) =>
            String(c[0]).match(/\/assets\/m1$/) &&
            (c[1] as { method?: string })?.method === "PATCH",
        ),
      ).toBe(true),
    );
  });

  it("shows a spinner on Save while the metadata PATCH is in flight", async () => {
    let resolvePatch!: (v: unknown) => void;
    const fm = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).match(/\/assets\/m1$/) && init?.method === "PATCH") {
        return new Promise((resolve) => {
          resolvePatch = () =>
            resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
        });
      }
      return mockFetchFree()(input, init);
    });
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByDisplayValue("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolvePatch(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  /**
   * The metadata drawer has three real boxes behind the route's patch schema,
   * but every failure became the same "Something went wrong" toast — so a name
   * the server rejected left the teacher guessing which box was at fault.
   */
  describe("metadata field errors (tier 1)", () => {
    async function openDrawer(fm: ReturnType<typeof mockFetchFree>) {
      vi.stubGlobal("fetch", fm);
      renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
      await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Intro clip"));
      await waitFor(() => expect(screen.getByDisplayValue("Intro clip")).toBeInTheDocument());
    }

    it("paints the name box when the server rejects it", async () => {
      const fm = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).match(/\/assets\/m1$/) && init?.method === "PATCH") {
          return Promise.resolve(
            Response.json(
              {
                success: false,
                error: "errors.validation",
                fields: { name: "errors.field.mediaNameRequired" },
              },
              { status: 400 },
            ),
          );
        }
        return mockFetchFree()(input, init);
      });
      await openDrawer(fm as unknown as ReturnType<typeof mockFetchFree>);

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(
        await screen.findByText("Enter a name for this file (300 characters or fewer)."),
      ).toBeInTheDocument();
      const box = screen.getByDisplayValue("Intro clip");
      await waitFor(() => expect(box).toHaveAttribute("aria-invalid", "true"));
      expect(box).toHaveAttribute("aria-describedby");
    });

    it("refuses to send an emptied name and says so on the box", async () => {
      const fm = mockFetchFree();
      await openDrawer(fm);
      fireEvent.change(screen.getByDisplayValue("Intro clip"), { target: { value: "  " } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(
        await screen.findByText("Enter a name for this file (300 characters or fewer)."),
      ).toBeInTheDocument();
      const patched = fm.mock.calls.some(
        (c) =>
          String(c[0]).match(/\/assets\/m1$/) && (c[1] as { method?: string })?.method === "PATCH",
      );
      expect(patched).toBe(false);
    });

    it("keeps the server's own refusal instead of a generic message", async () => {
      const fm = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).match(/\/assets\/m1$/) && init?.method === "PATCH") {
          return Promise.resolve(
            Response.json(
              { success: false, error: "This file belongs to another teacher." },
              { status: 403 },
            ),
          );
        }
        return mockFetchFree()(input, init);
      });
      await openDrawer(fm as unknown as ReturnType<typeof mockFetchFree>);

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("This file belongs to another teacher.")).toBeInTheDocument();
    });
  });

  it("lets a teacher delete a not-in-use file after confirming", async () => {
    const fm = mockFetchFree();
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Move to trash" })).not.toBeDisabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    // confirm dialog
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(
        fm.mock.calls.some(
          (c) =>
            String(c[0]).match(/\/assets\/m1/) &&
            (c[1] as { method?: string })?.method === "DELETE",
        ),
      ).toBe(true),
    );
  });

  it("shows a spinner on the delete-confirm button while the DELETE is in flight", async () => {
    let resolveDelete!: () => void;
    const fm = vi.fn((input: string, init?: { method?: string }) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.match(/\/api\/media\/assets\/m1$/) && method === "DELETE") {
        return new Promise((resolve) => {
          resolveDelete = () =>
            resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
        });
      }
      if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { asset: { ...VIDEO, usedCount: 0 }, usage: [] },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            assets: [{ ...VIDEO, usedCount: 0 }],
            total: 1,
            page: 1,
            pageSize: 24,
            usedBytes: 0,
            facets: { courses: [{ id: "c1", title: "Course One" }] },
          },
        }),
      });
    });
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Move to trash" })).not.toBeDisabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.getByRole("progressbar")).toBeInTheDocument());
    resolveDelete();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument(),
    );
  });

  it("shows a spinner on the bulk-delete confirm button while the request is in flight", async () => {
    let resolveDelete!: () => void;
    const fm = vi.fn((input: string, init?: { method?: string }) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.match(/\/api\/media\/assets\/m1$/) && method === "DELETE") {
        return new Promise((resolve) => {
          resolveDelete = () =>
            resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            assets: [{ ...VIDEO, usedCount: 0 }],
            total: 1,
            page: 1,
            pageSize: 24,
            usedBytes: 0,
            facets: { courses: [{ id: "c1", title: "Course One" }] },
          },
        }),
      });
    });
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("checkbox", { name: "Select file" }));
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.getByRole("progressbar")).toBeInTheDocument());
    resolveDelete();
    await waitFor(() => expect(fm.mock.calls.some((c) => String(c[0]).includes("/m1"))).toBe(true));
  });

  it("an admin force-deletes an in-use file with the ?force=1 flag", async () => {
    const fm = mockFetchFree({ usedCount: 3 });
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Move to trash" })).not.toBeDisabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("force=1"))).toBe(true),
    );
  });

  it("shows an error alert when the list request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve({ ok: false, json: async () => ({ success: false }) })),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() =>
      expect(screen.getByText("Something went wrong. Please try again.")).toBeInTheDocument(),
    );
  });

  it("re-fetches with a kind filter param when ModernFilter Apply runs", async () => {
    const fm = mockFetchFree();
    vi.stubGlobal("fetch", fm);
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /^audio$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("kind=AUDIO"))).toBe(true),
    );
  });

  // Luật §3.1 của epic: nhóm `dateRange` KHÔNG BAO GIỜ được đi thẳng lên query
  // param dưới tên nhóm — phải dịch qua `dateRangeFromValue` thành `from`/`to`.
  // Gửi `created=7days` thì API không hiểu và bộ lọc ngày mất tác dụng IM LẶNG,
  // nên lỗi này không thể phát hiện bằng mắt trên UI.
  it("nhóm ngày dịch thành from/to, KHÔNG gửi created= lên API", async () => {
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByLabelText(/from|từ ngày/i));
    await user.click(await screen.findByRole("button", { name: /last 7 days/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((c) => String(c[0]));
      expect(urls.some((u) => u.includes("from="))).toBe(true);
      expect(urls.some((u) => u.includes("created="))).toBe(false);
    });
  });

  // "7days" cố ý không có mốc `to` (nghĩa là "từ 7 ngày trước tới bây giờ").
  it("preset 7 ngày chỉ gửi from, không gửi to", async () => {
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByLabelText(/from|từ ngày/i));
    await user.click(await screen.findByRole("button", { name: /last 7 days/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() => {
      const withFrom = fetchMock.mock.calls
        .map((c) => String(c[0]))
        .filter((u) => u.includes("from="));
      expect(withFrom.length).toBeGreaterThan(0);
      expect(withFrom.every((u) => !u.includes("to="))).toBe(true);
    });
  });

  it("preset Hôm nay gửi cả from và to", async () => {
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByLabelText(/from|từ ngày/i));
    const todayBtns = await screen.findAllByRole("button", { name: /^today$/i });
    await user.click(todayBtns[0]);
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((c) => String(c[0]));
      expect(urls.some((u) => u.includes("from=") && u.includes("to="))).toBe(true);
    });
  });

  // Options của nhóm khoá học đến từ `facets.courses` của API, không phải hằng số.
  it("chip khoá học dựng từ facet của API và gửi courseId lên API", async () => {
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /^course one$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("courseId=c1"))).toBe(true),
    );
  });

  // Facet tính trên scope quyền, KHÔNG theo filter — nên sau khi lọc theo một
  // khoá học, chip khoá đó vẫn còn để bỏ chọn lại. Đây là hợp đồng client↔API.
  it("chip khoá học vẫn còn sau khi đã lọc theo nó", async () => {
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /^course one$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("courseId=c1"))).toBe(true),
    );
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    expect(screen.getByRole("button", { name: /^course one$/i })).toBeInTheDocument();
  });

  it("resets to page 1 when filters are applied", async () => {
    const fm = vi.fn((input: string, init?: { method?: string }) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { asset: { ...VIDEO, usedCount: 0 }, usage: [] },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            assets: [{ ...VIDEO, usedCount: 0 }],
            total: 50,
            page: 1,
            pageSize: 24,
            usedBytes: 0,
            facets: { courses: [] },
          },
        }),
      });
    });
    vi.stubGlobal("fetch", fm);
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    // Go to page 2 first.
    fireEvent.click(
      within(screen.getByRole("navigation")).getByRole("button", { name: "Go to page 2" }),
    );
    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("page=2"))).toBe(true),
    );
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /^audio$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() => {
      const afterApply = fm.mock.calls
        .map((c) => String(c[0]))
        .filter((u) => u.includes("kind=AUDIO"));
      expect(afterApply.length).toBeGreaterThan(0);
      expect(afterApply.every((u) => u.includes("page=1"))).toBe(true);
    });
  });
});

// ── Thùng rác media (spec 2026-08-08 §5.6) ──────────────────────────────────
describe("MediaManager — thùng rác", () => {
  const TRASHED = {
    ...VIDEO,
    id: "m9",
    name: "Old take",
    usedCount: 0,
    deletedAt: "2026-08-05T00:00:00.000Z",
    daysLeft: 2,
  };

  /** Danh sách chính vs danh sách thùng rác, phân biệt bằng `trashed=1`. */
  function mockTrashFetch(over?: { trashedBytes?: number }) {
    return vi.fn((input: string, init?: { method?: string }) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.includes("/restore")) {
        return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
      }
      if (method === "DELETE") {
        return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
      }
      if (url.match(/\/api\/media\/assets\/m9$/) && method === "GET") {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { asset: TRASHED, usage: [] } }),
        });
      }
      if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { asset: { ...VIDEO, usedCount: 0 }, usage: [] },
          }),
        });
      }
      const inTrash = url.includes("trashed=1");
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            assets: inTrash ? [TRASHED] : [{ ...VIDEO, usedCount: 0 }],
            total: 1,
            page: 1,
            pageSize: 24,
            usedBytes: 10 * 1024 * 1024,
            trashedBytes: over?.trashedBytes ?? 3 * 1024 * 1024,
            facets: { courses: [] },
          },
        }),
      });
    });
  }

  async function openTrashTab() {
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Trash/ }));
    await waitFor(() => expect(screen.getByText("Old take")).toBeInTheDocument());
  }

  it("nút xoá ở tab chính đọc là 'Chuyển vào thùng rác', không phải 'Xoá'", async () => {
    vi.stubGlobal("fetch", mockTrashFetch());
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    expect(await screen.findByRole("button", { name: "Move to trash" })).toBeInTheDocument();
    // Không còn nút xoá thẳng: mọi lệnh xoá ở tab chính đều đi qua thùng rác.
    expect(screen.queryByRole("button", { name: "Delete permanently" })).not.toBeInTheDocument();
  });

  it("tab Thùng rác gọi ?trashed=1 và hiện số ngày còn lại", async () => {
    const fm = mockTrashFetch();
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openTrashTab();

    expect(fm.mock.calls.some((c) => String(c[0]).includes("trashed=1"))).toBe(true);
    expect(screen.getByText("2 days left")).toBeInTheDocument();
  });

  it("Khôi phục gọi POST /restore rồi tải lại danh sách", async () => {
    const fm = mockTrashFetch();
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openTrashTab();
    fireEvent.click(screen.getByText("Old take"));
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));

    await waitFor(() =>
      expect(
        fm.mock.calls.some(
          (c) =>
            String(c[0]) === "/api/media/assets/m9/restore" &&
            (c[1] as { method?: string })?.method === "POST",
        ),
      ).toBe(true),
    );
  });

  it("Xoá vĩnh viễn gọi DELETE ?permanent=1 sau khi xác nhận", async () => {
    const fm = mockTrashFetch();
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openTrashTab();
    fireEvent.click(screen.getByText("Old take"));
    fireEvent.click(await screen.findByRole("button", { name: "Delete permanently" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(
        fm.mock.calls.some(
          (c) =>
            String(c[0]) === "/api/media/assets/m9?permanent=1" &&
            (c[1] as { method?: string })?.method === "DELETE",
        ),
      ).toBe(true),
    );
  });

  it("hàng loạt trong thùng rác: khôi phục nhiều tệp một lượt", async () => {
    const fm = mockTrashFetch();
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openTrashTab();
    fireEvent.click(screen.getByLabelText("Select all"));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));

    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("/m9/restore"))).toBe(true),
    );
  });

  it("thanh dung lượng nói rõ phần đang nằm trong thùng rác khi trashedBytes > 0", async () => {
    vi.stubGlobal("fetch", mockTrashFetch());
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText(/3\.0 MB in trash/)).toBeInTheDocument());
  });

  it("thùng rác rỗng ⇒ thanh dung lượng KHÔNG nhắc tới rác", async () => {
    vi.stubGlobal("fetch", mockTrashFetch({ trashedBytes: 0 }));
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.queryByText(/in trash/)).not.toBeInTheDocument();
  });

  it("đổi tab thì xoá lựa chọn cũ — nếu không, nút hàng loạt tác động lên tệp ở tab kia", async () => {
    vi.stubGlobal("fetch", mockTrashFetch());
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText("Select all"));
    expect(screen.getByText("1 selected")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Trash/ }));
    await waitFor(() => expect(screen.getByText("Old take")).toBeInTheDocument());
    expect(screen.queryByText("1 selected")).not.toBeInTheDocument();
  });
});

/**
 * Đ-7 — 4 `FieldLabel` + 1 hộp tìm kiếm trong file này trở thành nhãn thật /
 * `aria-label`. Ba ô meta nhận `id` từ `useFormErrors.fieldProps(...)`; CỐ Ý
 * không truyền `id` riêng cho chúng, vì đè id sẽ phá focus/scroll của tầng 1
 * báo lỗi (D-317/318).
 */
describe("MediaManager — tên khả truy cập của các ô (Đ-7)", () => {
  it("hộp tìm kiếm có tên dù không có nhãn nhìn thấy", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.getByLabelText("Search by name")).toBeInstanceOf(HTMLInputElement);
  });

  it("ba ô meta trong drawer tìm được bằng nhãn", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByDisplayValue("hls:g")).toBeInTheDocument());

    expect(screen.getByLabelText("Name")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
    expect(screen.getByLabelText("URL")).toBeInTheDocument();
  });

  it("ô name giữ nguyên id do fieldProps cấp — đè id sẽ phá focus của tầng 1 lỗi", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByDisplayValue("hls:g")).toBeInTheDocument());

    // useFormErrors đặt id theo khuôn `<idPrefix>-<field>`; nhãn phải trỏ đúng nó.
    const input = screen.getByLabelText("Name");
    const id = input.getAttribute("id");
    expect(id).toBeTruthy();
    expect(id).toContain("name");
    expect(document.querySelector(`label[for="${id}"]`)?.textContent).toContain("Name");
  });

  it("going to page 2 shows the second page of items", async () => {
    const assetPage2 = {
      ...VIDEO,
      id: "m2",
      name: "Second page clip",
      url: "https://example.com/page2.mp4",
    };
    const fm = vi.fn((input: string) => {
      const isPage2 = String(input).includes("page=2");
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            assets: [isPage2 ? assetPage2 : VIDEO],
            total: 50,
            page: isPage2 ? 2 : 1,
            pageSize: 24,
            usedBytes: 0,
            facets: { courses: [] },
          },
        }),
      });
    });
    vi.stubGlobal("fetch", fm);
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await screen.findByText("Intro clip");

    const pagination = screen.getByRole("navigation");
    await user.click(within(pagination).getByRole("button", { name: "Go to page 2" }));

    expect(await screen.findByText("Second page clip")).toBeInTheDocument();
  });

  it("renders ModernAppPage list shell with level-1 heading and no eyebrow", async () => {
    const { container } = renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await screen.findByText("Intro clip");
    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toHaveAttribute("data-app-page", "list");
    expect(screen.getByRole("heading", { level: 1, name: "Media library" })).toBeInTheDocument();
    expect(screen.queryByText("Media")).not.toBeInTheDocument();
  });
});
