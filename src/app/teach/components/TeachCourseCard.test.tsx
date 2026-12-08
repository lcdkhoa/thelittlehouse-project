import { describe, expect, it, vi, afterEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import TeachCourseCard from "./TeachCourseCard";

// The component uses `useRouter` from nextjs-toploader/app (not next/navigation,
// which test/setup mocks), so stub it here.
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const base = {
  id: "c1",
  title: "Toán 10",
  slug: "toan-10",
  coverImage: null,
  lastEdited: {
    at: "2026-07-05T10:00:00.000Z",
    by: { id: "u1", name: "Cô Lan" },
  },
  students: 84,
  modules: 6,
  ownerId: null,
};

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("TeachCourseCard", () => {
  it("shows the public visibility chip", () => {
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "PUBLIC" }} />),
    );
    expect(screen.getByText("Public")).toBeInTheDocument();
  });

  it("shows the private visibility chip", () => {
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "PRIVATE" }} />),
    );
    expect(screen.getByText("Private")).toBeInTheDocument();
  });

  it("shows the draft chip and a delete action for the owner", () => {
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "DRAFT" }} />),
    );
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete course" })).toBeInTheDocument();
  });

  it("shows the co-teacher badge and hides delete when the viewer is not the owner", () => {
    // No AuthProvider in the test tree → user is undefined; a non-null ownerId
    // makes isOwner false.
    renderWithProviders(
      withSnackbar(
        <TeachCourseCard course={{ ...base, visibility: "PUBLIC", ownerId: "someone-else" }} />,
      ),
    );
    expect(screen.getByText("Co-teacher")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete course" })).not.toBeInTheDocument();
  });

  it("renders last edited by you, by name, or date only", () => {
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "PUBLIC" }} viewerId="u1" />),
      { locale: "vi" },
    );
    expect(screen.getByText("Sửa lần cuối 05/07/2026 · bởi bạn")).toBeInTheDocument();

    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "PUBLIC" }} viewerId="u2" />),
      { locale: "vi" },
    );
    expect(screen.getByText("Sửa lần cuối 05/07/2026 · bởi Cô Lan")).toBeInTheDocument();

    renderWithProviders(
      withSnackbar(
        <TeachCourseCard
          course={{
            ...base,
            visibility: "PUBLIC",
            lastEdited: { at: base.lastEdited.at, by: null },
          }}
          viewerId="u1"
        />,
      ),
      { locale: "vi" },
    );
    expect(screen.getByText("Sửa lần cuối 05/07/2026")).toBeInTheDocument();
  });

  it("opens the delete confirm dialog from the trash action", async () => {
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "DRAFT" }} />),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete course" }));
    expect(screen.getByText(/and all its modules and lessons/i)).toBeInTheDocument();
  });

  it("DELETEs the course and closes the dialog on confirm", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "DRAFT" }} />),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete course" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/courses/c1", { method: "DELETE" }),
    );
  });

  // D-347/D5: deleting a course is irreversible and only greyed the button out.
  it("spins the delete confirm while the DELETE is in flight", async () => {
    let release!: () => void;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
        }),
    ) as unknown as typeof fetch;
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "DRAFT" }} />),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete course" }));
    const confirm = screen.getByRole("button", { name: "Delete" });
    await userEvent.click(confirm);

    await waitFor(() => expect(confirm.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(
      screen.getByRole("button", { name: "Cancel" }).querySelector(".MuiCircularProgress-root"),
    ).toBeNull();
    release();
  });

  it("surfaces a server error message on delete failure", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        json: () => Promise.resolve({ success: false, error: "boom" }),
      }),
    ) as unknown as typeof fetch;
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "DRAFT" }} />),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete course" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByText("boom")).toBeInTheDocument());
  });
});

describe("TeachCourseCard — ảnh bìa không tin được (D-460 H2)", () => {
  it("quotes a hostile cover URL so it cannot inject declarations", () => {
    const { container } = renderWithProviders(
      withSnackbar(
        <TeachCourseCard
          course={{
            ...base,
            visibility: "PUBLIC",
            coverImage: "https://x.test/a.png);position:fixed;inset:0",
          }}
        />,
      ),
    );
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(cover!).position).not.toBe("fixed");
    expect(getComputedStyle(cover!).backgroundImage).toContain(
      'url("https://x.test/a.png);position:fixed;inset:0")',
    );
  });

  it("rejects a javascript: cover URL", () => {
    const { container } = renderWithProviders(
      withSnackbar(
        <TeachCourseCard
          course={{ ...base, visibility: "PUBLIC", coverImage: "javascript:alert(1)" }}
        />,
      ),
    );
    const hasJavascript = Array.from(container.querySelectorAll<HTMLElement>("*")).some((el) =>
      getComputedStyle(el).backgroundImage.includes("javascript"),
    );
    expect(hasJavascript).toBe(false);
  });
});
