import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LearnLayout from "./layout";

// AuthGuard is the sign-in gate; a distinctive sentinel lets us assert which
// branch the layout took without pulling in the real (server-only) guard.
vi.mock("@/components/AuthGuard", () => ({ default: () => <div>GUARD</div> }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ resolveShareGuest: vi.fn() }));
vi.mock("@/lib/course-trial", () => ({ getTrialLesson: vi.fn() }));
vi.mock("../../components/ShareLinkNotice", () => ({
  default: ({ kind }: { kind: string }) => <div>{`NOTICE:${kind}`}</div>,
}));

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { resolveShareGuest } from "@/lib/share-access";
import { getTrialLesson } from "@/lib/course-trial";

const mockHeaders = vi.mocked(headers);
const mockRedirect = vi.mocked(redirect);
const mockResolve = vi.mocked(resolveShareGuest);
const mockTrial = vi.mocked(getTrialLesson);
const mockUser = vi.mocked(getCurrentUser);

function withPath(p: string) {
  mockHeaders.mockResolvedValue(new Map([["x-pathname", p]]) as never);
}

async function renderLayout(slug = "algebra") {
  const ui = await LearnLayout({
    children: <div>PLAYER</div>,
    params: Promise.resolve({ slug }),
  });
  render(ui);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUser.mockResolvedValue(null as never); // mặc định: khách vô danh
});

describe("LearnLayout (D-233 guest bypass)", () => {
  it("renders the player for a VALID share guest, skipping the sign-in guard", async () => {
    withPath("/courses/algebra/learn?share=tok");
    mockResolve.mockResolvedValue({ kind: "guest", courseId: "c1", slug: "algebra" });
    await renderLayout();
    expect(screen.getByText("PLAYER")).toBeInTheDocument();
    expect(screen.queryByText("GUARD")).not.toBeInTheDocument();
    expect(mockResolve).toHaveBeenCalledWith("algebra", "tok");
  });

  // Ngoại lệ bỏ qua guard sinh ra CHỈ để cứu khách VÔ DANH (D-236). Người đã
  // đăng nhập mà cũng bỏ qua thì mất `SessionSentinel` (phiên chết giữa chừng
  // không ai đá ra) và mất cổng chọn vai trò D-326 — một tài khoản Google mới
  // lặng lẽ được coi là học sinh mà chưa bao giờ được hỏi.
  it("người ĐÃ ĐĂNG NHẬP + token hợp lệ vẫn đi qua guard (sentinel + cổng vai trò)", async () => {
    withPath("/courses/algebra/learn?share=tok");
    mockResolve.mockResolvedValue({ kind: "guest", courseId: "c1", slug: "algebra" });
    mockUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
  });

  // Sửa 2026-08-16 (đo bằng trình duyệt thật, unit test tầng page không thấy):
  // layout chạy TRƯỚC page, nên với khách VÔ DANH cầm token hỏng thì `AuthGuard`
  // đá 307 về /login và trang giải thích ở tầng page không bao giờ chạy tới.
  // Người cầm một link đã hết hiệu lực bị đòi đăng nhập — họ còn chẳng có tài khoản.
  it("token hỏng ⇒ trang giải thích, KHÔNG đá về /login", async () => {
    withPath("/courses/algebra/learn?share=stale");
    mockResolve.mockResolvedValue(null);
    await renderLayout();
    expect(screen.getByText("NOTICE:invalid")).toBeInTheDocument();
    expect(screen.queryByText("GUARD")).not.toBeInTheDocument();
    expect(screen.queryByText("PLAYER")).not.toBeInTheDocument();
  });

  // Slug không tồn tại phải cho ra ĐÚNG cùng một màn hình — khác nhau là làm lộ
  // sự tồn tại của khoá.
  it("slug không tồn tại + token ⇒ cùng trang giải thích", async () => {
    withPath("/courses/khong-co-that/learn?share=bat-ky");
    mockResolve.mockResolvedValue(null);
    await renderLayout("khong-co-that");
    expect(screen.getByText("NOTICE:invalid")).toBeInTheDocument();
  });

  // Regression tự bắt được khi rà lại: một token đã XOAY VÒNG nằm trong bookmark
  // cũ KHÔNG được cướp quyền của người vốn đã vào học được bằng đường khác (đã
  // ghi danh, chủ khoá, trợ giảng). Trang giải thích chỉ dành cho người mà token
  // là chỗ dựa DUY NHẤT.
  it("người ĐÃ ĐĂNG NHẬP + token hỏng ⇒ đi tiếp qua guard, KHÔNG bị chặn bởi trang giải thích", async () => {
    withPath("/courses/algebra/learn?share=da-xoay-vong");
    mockResolve.mockResolvedValue(null);
    mockUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
    expect(screen.queryByText("NOTICE:invalid")).not.toBeInTheDocument();
  });

  it("does not touch the DB and uses the guard when there is no share token", async () => {
    withPath("/courses/algebra/learn");
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
    expect(mockResolve).not.toHaveBeenCalled();
  });

  describe("trial guest mode (D-444)", () => {
    it("renders the player for an anonymous trial guest when trial lesson exists", async () => {
      withPath("/courses/algebra/learn?trial=1");
      mockTrial.mockResolvedValue({ courseId: "c1", slug: "algebra", lessonId: "l1" });
      await renderLayout();
      expect(screen.getByText("PLAYER")).toBeInTheDocument();
      expect(screen.queryByText("GUARD")).not.toBeInTheDocument();
      expect(mockTrial).toHaveBeenCalledWith({ slug: "algebra" });
    });

    it("redirects to course overview when trial lesson does not exist (D-444 M3)", async () => {
      withPath("/courses/algebra/learn?trial=1");
      mockTrial.mockResolvedValue(null);
      await renderLayout();
      expect(mockRedirect).toHaveBeenCalledWith("/courses/algebra");
    });

    it("signed-in user with trial=1 falls through to guard (normal auth)", async () => {
      withPath("/courses/algebra/learn?trial=1");
      mockUser.mockResolvedValue({ id: "u1", role: "student" } as never);
      mockTrial.mockResolvedValue({ courseId: "c1", slug: "algebra", lessonId: "l1" });
      await renderLayout();
      expect(screen.getByText("GUARD")).toBeInTheDocument();
    });
  });
});
