import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Khung phủ toàn màn hình có test riêng — ở đây chỉ quan tâm NỘI DUNG + hành vi.
vi.mock("./ShareEntryShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "vi", setLocale: () => {} }),
}));
const authUser = { current: { id: "u-s", email: "s@x.com", role: "student" } as unknown };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: authUser.current }) }));

const mockRefresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

import ShareClaimGate from "./ShareClaimGate";

const mockFetch = vi.fn();
const KEY = "guest-progress:c1";

const ok = () => ({ ok: true, json: async () => ({ success: true, data: {} }) });
const fail = () => ({ ok: false, json: async () => ({ success: false, error: "x" }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", mockFetch);
  localStorage.clear();
  authUser.current = { id: "u-s", email: "s@x.com", role: "student" };
});
afterEach(() => vi.unstubAllGlobals());

function renderGate() {
  render(<ShareClaimGate courseId="c1" shareToken="tok" />);
}
const enrollBtn = () => screen.getByRole("button", { name: "shareLink.claim.enroll" });

describe("ShareClaimGate", () => {
  it("hiện email đang đăng nhập để người dùng biết mình là ai", () => {
    renderGate();
    expect(screen.getByText("shareLink.claim.signedInAs")).toBeInTheDocument();
  });

  // `useAuth` hydrate bất đồng bộ SAU khi server render, nên nhịp đầu `user` là
  // null. Vẽ vô điều kiện sẽ chớp một dòng "Đăng nhập với " cụt đuôi.
  it("chưa có email thì KHÔNG vẽ dòng 'đăng nhập với'", () => {
    authUser.current = null;
    renderGate();
    expect(screen.queryByText("shareLink.claim.signedInAs")).toBeNull();
    // Nút ghi danh vẫn phải có — người dùng không bị kẹt chờ hydrate.
    expect(enrollBtn()).toBeInTheDocument();
  });

  // `canViewOverview` (course-access.ts:46) trả false cho khoá PRIVATE với người
  // KHÔNG được mời và CHƯA ghi danh — tức đúng nhóm đang nhìn cổng này. Dẫn họ
  // sang `/courses/<slug>` là mời vào 404.
  it("đường thoát KHÔNG trỏ vào trang giới thiệu khoá (nhóm này bị 404 ở đó)", () => {
    const { container } = render(<ShareClaimGate courseId="c1" shareToken="tok" />);
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/courses"]);
  });

  it("gọi route ghi danh KÈM token khi bấm", async () => {
    mockFetch.mockResolvedValue(ok());
    renderGate();
    await userEvent.click(enrollBtn());
    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/courses/c1/enroll?share=tok",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("ghi danh xong mà KHÔNG có tiến độ khách ⇒ vào thẳng bài", async () => {
    mockFetch.mockResolvedValue(ok());
    renderGate();
    await userEvent.click(enrollBtn());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(screen.queryByText("shareLink.migrate.heading")).toBeNull();
  });

  it("chỉ có tiến độ học thử (trial-progress:c1) ⇒ ShareClaimGate coi như không có tiến độ, vào thẳng bài (D-444 M2)", async () => {
    localStorage.setItem(
      "trial-progress:c1",
      JSON.stringify({ completedLessonIds: ["l1"], quizScores: {} }),
    );
    mockFetch.mockResolvedValue(ok());
    renderGate();
    await userEvent.click(enrollBtn());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(screen.queryByText("shareLink.migrate.heading")).toBeNull();
  });

  it("blob rỗng KHÔNG tính là có tiến độ — không hỏi suông", async () => {
    localStorage.setItem(KEY, JSON.stringify({ completedLessonIds: [], quizScores: {} }));
    mockFetch.mockResolvedValue(ok());
    renderGate();
    await userEvent.click(enrollBtn());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(screen.queryByText("shareLink.migrate.heading")).toBeNull();
  });

  it("blob hỏng JSON ⇒ bỏ qua, vẫn vào bài", async () => {
    localStorage.setItem(KEY, "{khong-phai-json");
    mockFetch.mockResolvedValue(ok());
    renderGate();
    await userEvent.click(enrollBtn());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it("có tiến độ khách ⇒ HỎI trước, chưa chuyển gì", async () => {
    localStorage.setItem(KEY, JSON.stringify({ completedLessonIds: ["l1", "l2"], quizScores: {} }));
    mockFetch.mockResolvedValue(ok());
    renderGate();
    await userEvent.click(enrollBtn());
    await screen.findByText("shareLink.migrate.heading");
    expect(mockFetch).toHaveBeenCalledTimes(1); // mới chỉ ghi danh
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("đồng ý chuyển ⇒ POST guest-progress rồi xoá blob localStorage", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ completedLessonIds: ["l1"], quizScores: { l1: { score: 1, total: 2 } } }),
    );
    mockFetch.mockResolvedValue(ok());
    renderGate();
    await userEvent.click(enrollBtn());
    await screen.findByText("shareLink.migrate.heading");
    await userEvent.click(screen.getByRole("button", { name: "shareLink.migrate.confirm" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/courses/c1/guest-progress",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const body = JSON.parse(mockFetch.mock.calls[1][1].body as string);
    expect(body).toMatchObject({
      token: "tok",
      completedLessonIds: ["l1"],
      quizScores: { l1: { score: 1, total: 2 } },
    });
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("bỏ qua ⇒ vào bài, KHÔNG gọi guest-progress, blob giữ nguyên", async () => {
    localStorage.setItem(KEY, JSON.stringify({ completedLessonIds: ["l1"], quizScores: {} }));
    mockFetch.mockResolvedValue(ok());
    renderGate();
    await userEvent.click(enrollBtn());
    await screen.findByText("shareLink.migrate.heading");
    await userEvent.click(screen.getByRole("button", { name: "shareLink.migrate.skip" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  it("ghi danh lỗi ⇒ banner lỗi trong thẻ, nút vẫn bấm lại được", async () => {
    mockFetch.mockResolvedValue(fail());
    renderGate();
    await userEvent.click(enrollBtn());
    await waitFor(() => expect(screen.getByText("shareLink.claim.failed")).toBeInTheDocument());
    expect(enrollBtn()).not.toBeDisabled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("envelope success:false dù HTTP 200 vẫn là lỗi", async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: false, error: "x" }) });
    renderGate();
    await userEvent.click(enrollBtn());
    await waitFor(() => expect(screen.getByText("shareLink.claim.failed")).toBeInTheDocument());
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  // Chuyển tiến độ là việc PHỤ. Giữ người ta lại ở cổng vì nó hỏng là biến phiền
  // toái nhỏ thành bế tắc.
  it("chuyển tiến độ lỗi ⇒ vẫn vào bài, blob giữ lại để thử lần sau", async () => {
    localStorage.setItem(KEY, JSON.stringify({ completedLessonIds: ["l1"], quizScores: {} }));
    mockFetch.mockResolvedValueOnce(ok()).mockResolvedValueOnce(fail());
    renderGate();
    await userEvent.click(enrollBtn());
    await screen.findByText("shareLink.migrate.heading");
    await userEvent.click(screen.getByRole("button", { name: "shareLink.migrate.confirm" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  // MUI đặt `pointer-events: none` khi `loading`, nên cú bấm thứ hai KHÔNG xảy ra
  // được — không thể viết test "bấm hai lần". Thứ quan sát được là nút bị khoá
  // trong lúc request đang bay. (Chốt `if (busy) return` trong component là lớp
  // thứ hai; cả hai route đều idempotent nên double-submit vốn vô hại.)
  it("khoá nút trong lúc ghi danh — không có cửa cho cú bấm thứ hai", async () => {
    let release!: (v: unknown) => void;
    mockFetch.mockReturnValue(new Promise((r) => (release = r)));
    renderGate();
    await userEvent.click(enrollBtn());
    await waitFor(() => expect(enrollBtn()).toBeDisabled());
    expect(mockFetch).toHaveBeenCalledTimes(1);
    release(ok());
  });
});
