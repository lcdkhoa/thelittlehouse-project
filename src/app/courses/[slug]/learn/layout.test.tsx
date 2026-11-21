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
import { getCurrentUser } from "@/lib/auth";
import { resolveShareGuest } from "@/lib/share-access";
import { getTrialLesson } from "@/lib/course-trial";

const mockHeaders = vi.mocked(headers);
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
  it("không phiên + share token HỢP LỆ ⇒ vẫn AuthGuard", async () => {
    withPath("/courses/algebra/learn?share=tok");
    mockResolve.mockResolvedValue({ kind: "guest", courseId: "c1", slug: "algebra" });
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
    expect(screen.queryByText("PLAYER")).not.toBeInTheDocument();
  });

  // Người ĐÃ ĐĂNG NHẬP + token đi qua guard (sentinel + cổng vai trò)
  it("người ĐÃ ĐĂNG NHẬP + token hợp lệ vẫn đi qua guard (sentinel + cổng vai trò)", async () => {
    withPath("/courses/algebra/learn?share=tok");
    mockResolve.mockResolvedValue({ kind: "guest", courseId: "c1", slug: "algebra" });
    mockUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
  });

  it("người ĐÃ ĐĂNG NHẬP + token hỏng ⇒ đi tiếp qua guard", async () => {
    withPath("/courses/algebra/learn?share=da-xoay-vong");
    mockResolve.mockResolvedValue(null);
    mockUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
  });

  it("does not touch the DB and uses the guard when there is no share token", async () => {
    withPath("/courses/algebra/learn");
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
  });

  describe("trial guest mode (D-444)", () => {
    it("không phiên + trial=1 có bài học thử ⇒ AuthGuard", async () => {
      withPath("/courses/algebra/learn?trial=1");
      mockTrial.mockResolvedValue({ courseId: "c1", slug: "algebra", lessonId: "l1" });
      await renderLayout();
      expect(screen.getByText("GUARD")).toBeInTheDocument();
      expect(screen.queryByText("PLAYER")).not.toBeInTheDocument();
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
