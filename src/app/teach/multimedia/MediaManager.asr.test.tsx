import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, waitFor } from "../../../../test/render";

const snackbarError = vi.fn();
vi.mock("@/contexts/EntitlementContext", () => ({ useLimit: () => 200 }));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: snackbarError }),
}));
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  __esModule: true,
  default: () => null,
}));

import MediaManager from "./MediaManager";

const AUDIO = {
  id: "m1",
  kind: "AUDIO",
  provider: "R2",
  status: "READY",
  bunnyVideoId: null,
  url: "https://r2/a.mp3",
  providerKey: "audio/a.mp3",
  name: "Bai nghe 1",
  description: null,
  transcript: null,
  sizeBytes: 1024,
  durationSec: 600,
  width: null,
  height: null,
  ownerId: "u1",
  courseId: "c1",
  thumbnailUrl: null,
  usedCount: 0,
  usageComplete: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

/**
 * `detail` là thứ endpoint CHI TIẾT trả về; `transcribeStatus` là mã HTTP + body mà
 * route transcribe trả. Tách hai thứ để mỗi test chỉ chỉnh đúng phần nó quan tâm.
 */
function mockFetch(
  opts: {
    detail?: Record<string, unknown>;
    detailQueue?: Record<string, unknown>[];
    transcribe?: { ok: boolean; status: number; body: unknown };
  } = {},
) {
  const queue = opts.detailQueue ? [...opts.detailQueue] : null;
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/transcribe")) {
      const r = opts.transcribe ?? {
        ok: true,
        status: 202,
        body: { success: true, data: { status: "PENDING" } },
      };
      return Promise.resolve({ ok: r.ok, status: r.status, json: async () => r.body });
    }
    if (url.match(/\/api\/media\/assets\/m1$/) && (init?.method ?? "GET") === "GET") {
      const asset =
        queue && queue.length > 1 ? queue.shift() : (queue?.[0] ?? opts.detail ?? AUDIO);
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { asset, usage: [], usageHidden: 0 } }),
      });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          assets: [AUDIO],
          total: 1,
          page: 1,
          pageSize: 24,
          usedBytes: 1024,
          trashedCount: 0,
          facets: { courses: [] },
        },
      }),
    });
  });
}

async function openDrawer() {
  await waitFor(() => expect(screen.getByText("Bai nghe 1")).toBeInTheDocument());
  fireEvent.click(screen.getByText("Bai nghe 1"));
  await waitFor(() => expect(screen.getByTestId("asr-generate")).toBeInTheDocument());
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("MediaManager — transcript tự động (D-394)", () => {
  it("hiện nút tạo transcript cho tệp AUDIO", async () => {
    vi.stubGlobal("fetch", mockFetch());
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    expect(screen.getByTestId("asr-generate")).toHaveTextContent("Auto generate");
  });

  it("bấm nút ⇒ POST tới route transcribe và chuyển sang trạng thái đang chạy", async () => {
    const fm = mockFetch();
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    fireEvent.click(screen.getByTestId("asr-generate"));

    await waitFor(() =>
      expect(
        fm.mock.calls.some(
          (c) => String(c[0]).includes("/transcribe") && (c[1] as RequestInit)?.method === "POST",
        ),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(screen.getByTestId("asr-generate")).toHaveTextContent("Queued, starting shortly…"),
    );
  });

  // Ghi đè công sức gõ tay phải đi qua một bước xác nhận riêng.
  it("đã có transcript ⇒ hỏi xác nhận, rồi gọi lại kèm ?overwrite=1", async () => {
    const fm = mockFetch({
      transcribe: {
        ok: false,
        status: 409,
        body: { success: false, error: "ASR_TRANSCRIPT_EXISTS" },
      },
    });
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    fireEvent.click(screen.getByTestId("asr-generate"));

    await waitFor(() =>
      expect(screen.getByText("Overwrite the existing transcript?")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("asr-overwrite-confirm"));

    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("overwrite=1"))).toBe(true),
    );
  });

  // Tầng 2 của luật báo lỗi 3 tầng (D-317): lỗi nghiệp vụ ⇒ banner tại chỗ, KHÔNG toast.
  it("lỗi nghiệp vụ hiện banner trong form chứ không phải toast", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch({
        transcribe: { ok: false, status: 429, body: { success: false, error: "ASR_DAILY_LIMIT" } },
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    fireEvent.click(screen.getByTestId("asr-generate"));

    await waitFor(() =>
      expect(screen.getByText(/Today's transcription allowance is used up/)).toBeInTheDocument(),
    );
    expect(snackbarError).not.toHaveBeenCalled();
  });

  // `translate()` trả về CHÍNH cái khoá khi thiếu bản dịch, nên một mã lạ phải lùi về
  // câu chung chứ không được in mã thô lên màn hình.
  it("mã lỗi lạ lùi về câu chung, không in mã thô", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch({
        transcribe: { ok: false, status: 500, body: { success: false, error: "MA_LA_HOAC" } },
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    fireEvent.click(screen.getByTestId("asr-generate"));

    await waitFor(() =>
      expect(screen.getByText(/The transcript could not be generated/)).toBeInTheDocument(),
    );
    expect(screen.queryByText(/MA_LA_HOAC/)).not.toBeInTheDocument();
  });

  // Tầng 3: mất mạng là sự cố hệ thống ⇒ toast.
  it("mất mạng ⇒ toast, không phải banner", async () => {
    const fm = mockFetch();
    fm.mockImplementation(((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("/transcribe")) return Promise.reject(new Error("mat mang"));
      return mockFetch()(input, init);
    }) as never);
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    fireEvent.click(screen.getByTestId("asr-generate"));

    await waitFor(() => expect(snackbarError).toHaveBeenCalled());
    expect(document.getElementById("asr-error")).toBeNull();
  });

  it("trạng thái FAILED sẵn có được hiện ngay khi mở drawer", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch({
        detail: { ...AUDIO, transcriptStatus: "FAILED", transcriptError: "ASR_UPSTREAM" },
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    await waitFor(() =>
      expect(screen.getByText(/The speech recognition service is failing/)).toBeInTheDocument(),
    );
  });

  it("đang RUNNING thì nút bị khoá để không xin lượt thứ hai", async () => {
    vi.stubGlobal("fetch", mockFetch({ detail: { ...AUDIO, transcriptStatus: "RUNNING" } }));
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    await waitFor(() => expect(screen.getByTestId("asr-generate")).toBeDisabled());
  });

  // Thiếu bước nạp lại này thì giáo viên bấm Lưu và GHI ĐÈ kết quả vừa tạo bằng nội
  // dung cũ còn nằm trong ô.
  it("xong thì nạp lại nội dung transcript vào ô soạn", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        mockFetch({
          detailQueue: [
            { ...AUDIO, transcriptStatus: "RUNNING" },
            {
              ...AUDIO,
              transcriptStatus: "DONE",
              transcript: "Loi may vua go ra",
              transcriptError: null,
            },
          ],
        }),
      );
      renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });

      await vi.waitFor(() => expect(screen.getByText("Bai nghe 1")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Bai nghe 1"));
      await vi.waitFor(() => expect(screen.getByTestId("asr-generate")).toBeInTheDocument());

      await vi.advanceTimersByTimeAsync(5000);

      await vi.waitFor(() =>
        expect(screen.getByDisplayValue("Loi may vua go ra")).toBeInTheDocument(),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  // Rời màn hình thì vòng hỏi lại PHẢI dừng. Dùng `unmount` chứ không bấm nút đóng:
  // `ModernFormDrawer` render nút đóng bằng `IconButton` KHÔNG có `aria-label`, nên
  // không định vị được theo tên — lỗ khả truy cập có sẵn, nằm ngoài phạm vi đợt này.
  it("rời màn hình thì DỪNG hỏi lại trạng thái", async () => {
    vi.useFakeTimers();
    try {
      const fm = mockFetch({ detail: { ...AUDIO, transcriptStatus: "RUNNING" } });
      vi.stubGlobal("fetch", fm);
      const view = renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });

      await vi.waitFor(() => expect(screen.getByText("Bai nghe 1")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Bai nghe 1"));
      await vi.waitFor(() => expect(screen.getByTestId("asr-generate")).toBeInTheDocument());

      await vi.advanceTimersByTimeAsync(5000);
      const afterOnePoll = fm.mock.calls.filter((c) => String(c[0]).match(/\/assets\/m1$/)).length;

      view.unmount();
      await vi.advanceTimersByTimeAsync(20000);

      expect(fm.mock.calls.filter((c) => String(c[0]).match(/\/assets\/m1$/)).length).toBe(
        afterOnePoll,
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("hiện badge 'Done' khi trạng thái transcript là DONE", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch({
        detail: { ...AUDIO, transcriptStatus: "DONE", transcript: "Existing text" },
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();

    expect(screen.getByText("Done")).toBeInTheDocument();
  });
});

/**
 * D-397: server đóng dấu `transcriptSource: manual` mỗi khi PATCH có trường `transcript`.
 * Nên client chỉ được gửi trường đó khi giáo viên THẬT SỰ sửa nó — nếu không, đổi tên tệp
 * rồi bấm Lưu là bản do máy tạo bị khai thành người gõ.
 */
describe("MediaManager — Lưu không làm mất dấu nguồn transcript (D-397)", () => {
  const ASR_DONE = {
    ...AUDIO,
    transcriptStatus: "DONE",
    transcriptSource: "asr",
    transcript: "Loi may vua go ra",
  };

  /** Body JSON của mọi lần PATCH, theo thứ tự. */
  const patchBodies = (fm: ReturnType<typeof mockFetch>) =>
    fm.mock.calls
      .filter((c) => (c[1] as RequestInit | undefined)?.method === "PATCH")
      .map((c) => JSON.parse(String((c[1] as RequestInit).body)) as Record<string, unknown>);

  async function openLoaded(fm: ReturnType<typeof mockFetch>) {
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await openDrawer();
    await waitFor(() =>
      expect(screen.getByLabelText("Transcript")).toHaveValue(ASR_DONE.transcript),
    );
  }

  async function save(fm: ReturnType<typeof mockFetch>, count: number) {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patchBodies(fm)).toHaveLength(count));
  }

  it("chỉ đổi tên ⇒ PATCH KHÔNG mang trường transcript", async () => {
    const fm = mockFetch({ detail: ASR_DONE });
    await openLoaded(fm);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ten moi" } });
    await save(fm, 1);

    const [body] = patchBodies(fm);
    expect(body.name).toBe("Ten moi");
    expect(body).not.toHaveProperty("transcript");
  });

  it("sửa transcript ⇒ PATCH mang nội dung mới", async () => {
    const fm = mockFetch({ detail: ASR_DONE });
    await openLoaded(fm);

    fireEvent.change(screen.getByLabelText("Transcript"), { target: { value: "Da sua tay" } });
    await save(fm, 1);

    expect(patchBodies(fm)[0].transcript).toBe("Da sua tay");
  });

  it("xoá trắng transcript ⇒ PATCH gửi null", async () => {
    const fm = mockFetch({ detail: ASR_DONE });
    await openLoaded(fm);

    fireEvent.change(screen.getByLabelText("Transcript"), { target: { value: "   " } });
    await save(fm, 1);

    expect(patchBodies(fm)[0]).toHaveProperty("transcript", null);
  });

  it("chỉ thêm khoảng trắng hai đầu ⇒ coi như không sửa", async () => {
    const fm = mockFetch({ detail: ASR_DONE });
    await openLoaded(fm);

    fireEvent.change(screen.getByLabelText("Transcript"), {
      target: { value: `  ${ASR_DONE.transcript}\n` },
    });
    await save(fm, 1);

    expect(patchBodies(fm)[0]).not.toHaveProperty("transcript");
  });

  it("Lưu lần hai sau khi đã lưu bản sửa ⇒ không gửi lại transcript", async () => {
    const fm = mockFetch({ detail: ASR_DONE });
    await openLoaded(fm);

    fireEvent.change(screen.getByLabelText("Transcript"), { target: { value: "Da sua tay" } });
    await save(fm, 1);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ten moi" } });
    await save(fm, 2);

    expect(patchBodies(fm)[1]).not.toHaveProperty("transcript");
  });

  it("máy vừa tạo xong trong lúc drawer mở ⇒ Lưu không khai bản đó là gõ tay", async () => {
    vi.useFakeTimers();
    try {
      const fm = mockFetch({
        detailQueue: [{ ...AUDIO, transcriptStatus: "RUNNING" }, ASR_DONE],
      });
      vi.stubGlobal("fetch", fm);
      renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
      await vi.waitFor(() => expect(screen.getByText("Bai nghe 1")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Bai nghe 1"));
      await vi.waitFor(() => expect(screen.getByTestId("asr-generate")).toBeInTheDocument());

      await vi.advanceTimersByTimeAsync(5000);
      await vi.waitFor(() =>
        expect(screen.getByLabelText("Transcript")).toHaveValue(ASR_DONE.transcript),
      );

      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await vi.waitFor(() => expect(patchBodies(fm)).toHaveLength(1));
      expect(patchBodies(fm)[0]).not.toHaveProperty("transcript");
    } finally {
      vi.useRealTimers();
    }
  });
});
