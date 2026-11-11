import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import EnrollCta from "./EnrollCta";

/** Hero CTA for the course overview (D-147) — five viewer states + enroll flow. */

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function render(props: Partial<Parameters<typeof EnrollCta>[0]> = {}) {
  return renderWithProviders(
    withSnackbar(
      <EnrollCta
        courseId="c1"
        courseSlug="algebra"
        courseTitle="Algebra"
        isAuthenticated
        isTeacher={false}
        enrolled={false}
        isOwnerOrAdmin={false}
        progressPercent={null}
        canUnenroll={false}
        {...props}
      />,
    ),
    { locale: "en" },
  );
}

beforeEach(() => push.mockClear());
afterEach(() => vi.unstubAllGlobals());

describe("EnrollCta states", () => {
  it("owner/admin sees preview (→ /learn) + manage links", () => {
    render({ isOwnerOrAdmin: true });
    expect(screen.getByRole("link", { name: /preview course/i })).toHaveAttribute(
      "href",
      "/courses/algebra/learn?preview=1",
    );
    expect(screen.getByRole("link", { name: /manage course/i })).toHaveAttribute(
      "href",
      "/teach/courses/c1",
    );
  });

  it("an enrolled learner sees continue (→ /learn, which auto-resumes) + progress + unenroll", () => {
    render({ enrolled: true, progressPercent: 40, canUnenroll: true });
    expect(screen.getByRole("link", { name: /continue learning/i })).toHaveAttribute(
      "href",
      "/courses/algebra/learn",
    );
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unenroll" })).toBeInTheDocument();
  });

  it("an enrolled learner at 100% sees a review CTA instead of continue (D-228)", () => {
    render({ enrolled: true, progressPercent: 100, canUnenroll: false });
    expect(screen.getByRole("link", { name: /review course/i })).toHaveAttribute(
      "href",
      "/courses/algebra/learn",
    );
    expect(screen.queryByRole("link", { name: /continue learning/i })).toBeNull();
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("an enrolled learner without an unenroll option sees continue but no unenroll button", () => {
    render({ enrolled: true, progressPercent: null, canUnenroll: false });
    expect(screen.getByRole("link", { name: /continue learning/i })).toHaveAttribute(
      "href",
      "/courses/algebra/learn",
    );
    expect(screen.queryByRole("button", { name: "Unenroll" })).toBeNull();
  });

  it("a teacher sees the cannot-enroll notice", () => {
    render({ isTeacher: true });
    expect(screen.getByText(/cannot enroll as learners/i)).toBeInTheDocument();
  });

  it("an anonymous visitor sees an enroll-free link carrying the return path", () => {
    render({ isAuthenticated: false });
    expect(screen.getByRole("link", { name: /enroll for free/i })).toHaveAttribute(
      "href",
      "/login?next=%2Fcourses%2Falgebra",
    );
  });

  it("an anonymous visitor with valid shareToken sees continue learning carrying share", () => {
    render({ isAuthenticated: false, shareToken: "token-123" });
    expect(screen.getByRole("link", { name: /continue learning/i })).toHaveAttribute(
      "href",
      "/courses/algebra/learn?share=token-123",
    );
  });

  it("an anonymous visitor sees trial CTA when trialHref is provided (D-444)", () => {
    render({ isAuthenticated: false, trialHref: "/courses/algebra/learn?lesson=l1&trial=1" });
    expect(screen.getByRole("link", { name: /try the first lesson/i })).toHaveAttribute(
      "href",
      "/courses/algebra/learn?lesson=l1&trial=1",
    );
  });

  it("an anonymous visitor does NOT see trial CTA when trialHref is not provided", () => {
    render({ isAuthenticated: false, trialHref: null });
    expect(screen.queryByRole("link", { name: /try the first lesson/i })).toBeNull();
  });

  it("authenticated user does NOT see trial CTA even if trialHref is passed", () => {
    render({
      isAuthenticated: true,
      enrolled: false,
      trialHref: "/courses/algebra/learn?lesson=l1&trial=1",
    });
    expect(screen.queryByRole("link", { name: /try the first lesson/i })).toBeNull();
  });
});

describe("EnrollCta enroll flow", () => {
  it("enrolls and navigates into the player on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200 })),
    );
    render();
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/courses/algebra/learn"));
  });

  // 403 KHÔNG còn nghĩa "hết chỗ": pha 2 bỏ hẳn phép kiểm sức chứa ở đường ghi
  // danh tự do, nên lý do duy nhất còn lại là vai trò không được ghi danh
  // (D-150). Nói "lớp đã đủ sĩ số" ở đây là chỉ sai chỗ cho người dùng.
  it("shows a role-blocked message on a 403, not a capacity message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 403 })),
    );
    render();
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));
    expect(await screen.findByText(/cannot enroll in courses/i)).toBeInTheDocument();
    expect(screen.queryByText(/reached its capacity/i)).not.toBeInTheDocument();
  });

  it("shows a generic failure when the request throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network");
      }),
    );
    render();
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));
    expect(await screen.findByText(/could not enroll/i)).toBeInTheDocument();
  });
  // D-347/D5: the primary learner CTA of the whole overview page. It swapped to
  // "Enrolling…" with no spinner. Owner's call: keep the verb, spinner beside it.
  it("spins beside the Enrolling… label while the request is in flight", async () => {
    let release!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true, status: 200 });
          }),
      ),
    );
    render();
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));

    const btn = await screen.findByRole("button", { name: /Enrolling/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
    await waitFor(() => expect(push).toHaveBeenCalled());
  });
});
