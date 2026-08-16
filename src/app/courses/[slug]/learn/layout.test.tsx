import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LearnLayout from "./layout";

// AuthGuard is the sign-in gate; a distinctive sentinel lets us assert which
// branch the layout took without pulling in the real (server-only) guard.
vi.mock("@/components/AuthGuard", () => ({ default: () => <div>GUARD</div> }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ resolveShareGuest: vi.fn() }));
vi.mock("../../components/ShareLinkNotice", () => ({
  default: ({ kind }: { kind: string }) => <div>{`NOTICE:${kind}`}</div>,
}));

import { headers } from "next/headers";
import { resolveShareGuest } from "@/lib/share-access";

const mockHeaders = vi.mocked(headers);
const mockResolve = vi.mocked(resolveShareGuest);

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

beforeEach(() => vi.clearAllMocks());

describe("LearnLayout (D-233 guest bypass)", () => {
  it("renders the player for a VALID share guest, skipping the sign-in guard", async () => {
    withPath("/courses/algebra/learn?share=tok");
    mockResolve.mockResolvedValue({ kind: "guest", courseId: "c1", slug: "algebra" });
    await renderLayout();
    expect(screen.getByText("PLAYER")).toBeInTheDocument();
    expect(screen.queryByText("GUARD")).not.toBeInTheDocument();
    expect(mockResolve).toHaveBeenCalledWith("algebra", "tok");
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

  it("does not touch the DB and uses the guard when there is no share token", async () => {
    withPath("/courses/algebra/learn");
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
    expect(mockResolve).not.toHaveBeenCalled();
  });
});
