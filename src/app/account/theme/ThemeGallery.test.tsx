import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMessages, translate } from "@/i18n";
import { createThemeSkin } from "@/styles/theme";

vi.mock("@/contexts/LocaleContext", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("@/themes/ThemePreferenceContext", () => ({ useThemePreference: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useEntitlements: vi.fn() }));

import ThemeGallery from "./ThemeGallery";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useThemePreference } from "@/themes/ThemePreferenceContext";

const mockedPref = vi.mocked(useThemePreference);
const mockedSnackbar = vi.mocked(useSnackbar);

function pref(over: Partial<ReturnType<typeof useThemePreference>> = {}) {
  const value = {
    themePreset: null,
    setThemePreset: vi.fn(),
    patternIntensity: "soft",
    setPatternIntensity: vi.fn(),
    ...over,
  };
  mockedPref.mockReturnValue(value as never);
  return value;
}

function renderGallery() {
  return render(
    <ThemeProvider theme={createThemeSkin("nha-nho")}>
      <ThemeGallery />
    </ThemeProvider>,
  );
}

/** Tên bộ trên từng thẻ, theo đúng thứ tự hiển thị. "themes.default" cũng xuất
 *  hiện ở cột xem thử, nên phải soi trong thẻ chứ không dùng getByText toàn trang. */
function cardNames() {
  return screen
    .getAllByTestId("theme-card")
    .map((card) => card.querySelector('[data-testid="theme-card-name"]')?.textContent ?? "");
}

/** Bấm vào THẺ mang tên này (không phải chỗ nào khác có cùng chuỗi). */
function clickCard(name: string) {
  const card = screen
    .getAllByTestId("theme-card")
    .find((c) => c.querySelector('[data-testid="theme-card-name"]')?.textContent === name);
  if (!card) throw new Error(`không tìm thấy thẻ "${name}"`);
  fireEvent.click(card);
}

const errorToast = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mockedSnackbar.mockReturnValue({
    error: errorToast,
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  } as never);
});

describe("ThemeGallery — bày và lọc", () => {
  it('bày "Mặc định hệ thống" + đủ 6 bộ khi chưa lọc', () => {
    pref();
    renderGallery();

    expect(cardNames()).toEqual([
      "themes.default",
      "themes.names.nha-nho",
      "themes.names.hoc-vui",
      "themes.names.hop-mau",
      "themes.names.muc-tim",
      "themes.names.bang-xanh",
      "themes.names.tia-sang",
    ]);
  });

  it("lọc THCS chỉ còn Mực tím — và vẫn giữ thẻ mặc định", () => {
    pref();
    renderGallery();

    fireEvent.click(screen.getByRole("button", { name: "themes.page.levels.middle" }));

    expect(cardNames()).toEqual(["themes.default", "themes.names.muc-tim"]);
  });

  it("đánh dấu đúng thẻ đang dùng, không phải thẻ mặc định", () => {
    pref({ themePreset: "hop-mau" });
    renderGallery();

    const cards = screen.getAllByTestId("theme-card");
    const pressed = cards.filter((c) => c.getAttribute("aria-pressed") === "true");
    expect(pressed).toHaveLength(1);
    expect(pressed[0].textContent).toContain("themes.names.hop-mau");
  });
});

describe("ThemeGallery — lưu bộ giao diện", () => {
  it("cập nhật lạc quan rồi PATCH ĐÚNG một khoá themePreset", async () => {
    const { setThemePreset } = pref({ themePreset: null });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    renderGallery();

    clickCard("themes.names.muc-tim");

    expect(setThemePreset).toHaveBeenCalledWith("muc-tim");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/account/theme",
      expect.objectContaining({ method: "PATCH" }),
    );
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    // Kèm `patternIntensity` vào đây là biến một thao tác thành hai lần ghi
    // (bẫy đã ghi ở HeaderAuth.tsx:113-115).
    expect(body).toEqual({ themePreset: "muc-tim" });
  });

  it("bấm thẻ mặc định gửi themePreset: null chứ không phải id của host", async () => {
    const { setThemePreset } = pref({ themePreset: "muc-tim" });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    renderGallery();

    clickCard("themes.default");

    expect(setThemePreset).toHaveBeenCalledWith(null);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ themePreset: null });
  });

  it("lăn ngược về bộ CŨ và báo lỗi khi máy chủ từ chối", async () => {
    const { setThemePreset } = pref({ themePreset: "bang-xanh" });
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false } as Response);
    renderGallery();

    clickCard("themes.names.hoc-vui");

    expect(setThemePreset).toHaveBeenCalledWith("hoc-vui");
    await waitFor(() => expect(setThemePreset).toHaveBeenCalledWith("bang-xanh"));
    expect(errorToast).toHaveBeenCalledWith("errors.generic");
  });

  // Trên trang, thẻ không biến mất sau khi bấm (khác menu cũ), nên bấm liên tiếp
  // là chuyện thường. Lần bấm CŨ hỏng không được phép xoá lựa chọn MỚI đã lưu.
  it("lần bấm cũ hỏng KHÔNG lăn ngược đè lên lựa chọn mới đã lưu", async () => {
    const { setThemePreset } = pref({ themePreset: null });
    let failFirst: (v: Response) => void = () => {};
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (failFirst = resolve)))
      .mockResolvedValue({ ok: true } as Response);
    renderGallery();

    clickCard("themes.names.hoc-vui"); // A — treo lơ lửng
    clickCard("themes.names.muc-tim"); // B — xong ngay
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));

    failFirst({ ok: false } as Response); // A hỏng SAU khi B đã lưu
    await waitFor(() => expect(setThemePreset).toHaveBeenCalledWith("muc-tim"));

    // Không có cú lăn ngược nào, và không có toast — B mới là sự thật.
    expect(setThemePreset).toHaveBeenCalledTimes(2);
    expect(setThemePreset.mock.calls.map((c) => c[0])).toEqual(["hoc-vui", "muc-tim"]);
    expect(errorToast).not.toHaveBeenCalled();
  });

  // `t()` ở đây bị mock thành `k => k`, nên MỌI assert `toHaveBeenCalledWith("<khoá>")`
  // đều xanh dù khoá đó không tồn tại trong catalog — người dùng thì thấy chuỗi thô.
  // Ca này soi thẳng vào catalog thật: khoá mà component đưa cho `t` phải dịch ra
  // được một CÂU, ở cả vi và en.
  it("khoá lỗi mà component dùng phải có thật trong catalog vi + en", async () => {
    pref({ themePreset: null });
    vi.spyOn(global, "fetch").mockRejectedValue(new Error("offline"));
    renderGallery();

    clickCard("themes.names.hoc-vui");

    await waitFor(() => expect(errorToast).toHaveBeenCalled());
    const key = errorToast.mock.calls[0][0] as string;
    expect(translate(getMessages("vi"), key)).not.toBe(key);
    expect(translate(getMessages("en"), key)).not.toBe(key);
  });

  it("lăn ngược khi mất mạng (fetch ném)", async () => {
    const { setThemePreset } = pref({ themePreset: null });
    vi.spyOn(global, "fetch").mockRejectedValue(new Error("offline"));
    renderGallery();

    clickCard("themes.names.hoc-vui");

    await waitFor(() => expect(setThemePreset).toHaveBeenCalledWith(null));
    expect(errorToast).toHaveBeenCalledWith("errors.generic");
  });
});

describe("ThemeGallery — hoa văn nền", () => {
  it("PATCH CHỈ patternIntensity — không đụng tới bộ đang chọn", async () => {
    const { setPatternIntensity } = pref({ themePreset: "muc-tim", patternIntensity: "soft" });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    renderGallery();

    fireEvent.click(screen.getByRole("button", { name: /themes\.pattern\.bold/ }));

    expect(setPatternIntensity).toHaveBeenCalledWith("bold");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ patternIntensity: "bold" });
  });

  it("lăn ngược nấc hoa văn khi lưu hỏng", async () => {
    const { setPatternIntensity } = pref({ patternIntensity: "bold" });
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false } as Response);
    renderGallery();

    fireEvent.click(screen.getByRole("button", { name: /themes\.pattern\.flat/ }));

    expect(setPatternIntensity).toHaveBeenCalledWith("flat");
    await waitFor(() => expect(setPatternIntensity).toHaveBeenCalledWith("bold"));
    expect(errorToast).toHaveBeenCalledWith("errors.generic");
  });
});

// D-356 A1 đã gỡ cổng tier khỏi theme app. Trang này KHÔNG đọc `useEntitlements`,
// nên bốn ca dưới đây hôm nay xanh vì cùng một lý do. Chúng là CHỐT CHẶN HỒI QUY:
// ngày nào có người bọc lại một cổng tier (`useFeature` / `ModernPremiumFeature`) vào đây, ca "free" đỏ trước.
describe("ThemeGallery — không có cổng tier (D-356 A1)", () => {
  it.each(["free", "premium", "ultra"])("gói %s thấy đủ 7 bộ và cả 3 nấc hoa văn", (planKey) => {
    vi.mocked(useEntitlements).mockReturnValue({ planKey } as never);
    pref();
    renderGallery();

    expect(screen.getAllByTestId("theme-card")).toHaveLength(7);
    expect(screen.getByRole("button", { name: /themes\.pattern\.flat/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /themes\.pattern\.bold/ })).toBeInTheDocument();
  });
});
