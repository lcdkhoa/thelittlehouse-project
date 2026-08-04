import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  beginIntentionalSignOut,
  clearIntentionalSignOut,
  isIntentionalSignOut,
} from "@/lib/signout-intent";
import SessionSentinel from "./SessionSentinel";

/**
 * Chốt chặn phía CLIENT cho các segment đã bọc `AuthGuard`. `AuthGuard` chỉ chạy
 * lúc server render; nếu session mất đi KHI người dùng đang đứng trên trang
 * (đăng xuất ở tab khác, session hết hạn, hoặc bị đuổi bởi trần thiết bị mỗi
 * tier) thì không có gì đá họ ra — họ ngồi lại trên một trang lẽ ra phải đăng
 * nhập. Sentinel này đưa họ về /login.
 *
 * Better Auth **giữ nguyên `data` cũ khi fetch lỗi** và chỉ set `error`
 * (`client/session-atom.mjs` nhánh catch), nên `data === null && error === null`
 * là câu trả lời THẬT từ server, không phải mạng hỏng.
 */

const replace = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ replace }) }));

const useSession = vi.fn();
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession: () => useSession() } }));

beforeEach(() => {
  vi.clearAllMocks();
  clearIntentionalSignOut();
});

const SESSION = { data: { user: { id: "u1" } }, error: null, isPending: false };
const GONE = { data: null, error: null, isPending: false };

describe("SessionSentinel", () => {
  it("không làm gì khi còn session", () => {
    useSession.mockReturnValue(SESSION);
    render(<SessionSentinel />);
    expect(replace).not.toHaveBeenCalled();
  });

  it("đá về /login khi server trả về KHÔNG có session", async () => {
    useSession.mockReturnValue(GONE);
    render(<SessionSentinel />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  });

  it("KHÔNG đá khi còn đang tải — lúc mount `data` là null nhưng chưa biết gì", () => {
    useSession.mockReturnValue({ data: null, error: null, isPending: true });
    render(<SessionSentinel />);
    expect(replace).not.toHaveBeenCalled();
  });

  it("KHÔNG đá khi fetch lỗi (mất mạng) — đá là đuổi oan người đang đăng nhập", () => {
    useSession.mockReturnValue({ data: null, error: new Error("offline"), isPending: false });
    render(<SessionSentinel />);
    expect(replace).not.toHaveBeenCalled();
  });

  it("KHÔNG đá khi người dùng CHỦ ĐỘNG đăng xuất — nếu không sẽ giành đường với điều hướng về trang chủ", () => {
    beginIntentionalSignOut();
    useSession.mockReturnValue(GONE);
    render(<SessionSentinel />);
    expect(replace).not.toHaveBeenCalled();
  });

  it("thấy có session thì xoá cờ chủ động — nếu không sentinel tắt vĩnh viễn sau lần đăng xuất đầu", () => {
    beginIntentionalSignOut();
    useSession.mockReturnValue(SESSION);
    render(<SessionSentinel />);
    expect(isIntentionalSignOut()).toBe(false);
  });

  it("chỉ đá MỘT lần dù render lại nhiều lần", async () => {
    useSession.mockReturnValue(GONE);
    const { rerender } = render(<SessionSentinel />);
    rerender(<SessionSentinel />);
    rerender(<SessionSentinel />);
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
  });

  it("không vẽ ra gì cả", () => {
    useSession.mockReturnValue(SESSION);
    const { container } = render(<SessionSentinel />);
    expect(container).toBeEmptyDOMElement();
  });
});
