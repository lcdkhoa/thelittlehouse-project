import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LearnLayout from "./layout";

// AuthGuard is the sign-in gate; a distinctive sentinel lets us assert which
// branch the layout took without pulling in the real (server-only) guard.
vi.mock("@/components/AuthGuard", () => ({ default: () => <div>GUARD</div> }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ resolveShareGuest: vi.fn() }));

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

  it("falls through to the sign-in guard for an invalid/rotated token", async () => {
    withPath("/courses/algebra/learn?share=stale");
    mockResolve.mockResolvedValue(null);
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
    expect(screen.queryByText("PLAYER")).not.toBeInTheDocument();
  });

  it("does not touch the DB and uses the guard when there is no share token", async () => {
    withPath("/courses/algebra/learn");
    await renderLayout();
    expect(screen.getByText("GUARD")).toBeInTheDocument();
    expect(mockResolve).not.toHaveBeenCalled();
  });
});
