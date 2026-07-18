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
        resumeLessonId={null}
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
  it("owner/admin sees preview + manage links", () => {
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

  it("an enrolled learner sees continue + progress + unenroll", () => {
    render({ enrolled: true, resumeLessonId: "l9", progressPercent: 40, canUnenroll: true });
    expect(screen.getByRole("link", { name: /continue learning/i })).toHaveAttribute(
      "href",
      "/courses/algebra/learn?lesson=l9",
    );
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unenroll" })).toBeInTheDocument();
  });

  it("an enrolled learner with no resume lesson links to the plain player", () => {
    render({ enrolled: true, resumeLessonId: null, progressPercent: null });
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

  it("an anonymous visitor sees a sign-in link carrying the return path", () => {
    render({ isAuthenticated: false });
    expect(screen.getByRole("link", { name: /sign in to enroll/i })).toHaveAttribute(
      "href",
      "/login?next=%2Fcourses%2Falgebra",
    );
  });
});

describe("EnrollCta enroll flow", () => {
  it("enrolls and navigates to the player on success", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200 })));
    render();
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/courses/algebra/learn"));
  });

  it("shows a capacity message on a 403", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 403 })));
    render();
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));
    expect(await screen.findByText(/reached its capacity/i)).toBeInTheDocument();
  });

  it("shows a generic failure when the request throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("network");
    }));
    render();
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));
    expect(await screen.findByText(/could not enroll/i)).toBeInTheDocument();
  });
});
