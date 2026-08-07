import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import CreateCourseButton from "./CreateCourseButton";

// The component uses `useRouter` from nextjs-toploader/app (not next/navigation,
// which test/setup mocks), so stub it here.
const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-fetch", () => ({ apiFetch }));

async function openDialog() {
  renderWithProviders(<CreateCourseButton />, { locale: "en" });
  await userEvent.click(screen.getByRole("button", { name: "Create course" }));
  await screen.findByText("Create a new course");
}

beforeEach(() => {
  push.mockClear();
  apiFetch.mockReset();
});
afterEach(() => vi.clearAllMocks());

describe("CreateCourseButton", () => {
  it("opens the create-course dialog when the trigger is clicked", async () => {
    await openDialog();
    expect(screen.getByText("Create a new course")).toBeInTheDocument();
  });

  it("auto-derives the slug from the title until the slug is edited", async () => {
    await openDialog();
    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Đại Số 10!" },
    });
    // Vietnamese diacritics stripped, đ→d, spaces→hyphens.
    expect(screen.getByRole("textbox", { name: /slug/i })).toHaveValue("dai-so-10");

    // Once the teacher edits the slug, it stops tracking the title.
    fireEvent.change(screen.getByRole("textbox", { name: /slug/i }), {
      target: { value: "custom" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Another" },
    });
    expect(screen.getByRole("textbox", { name: /slug/i })).toHaveValue("custom");
  });

  it("keeps submit disabled until title and excerpt are filled", async () => {
    await openDialog();
    const submit = screen.getByRole("button", { name: "Create" });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Course" },
    });
    expect(submit).toBeDisabled(); // excerpt still empty
    fireEvent.change(screen.getByRole("textbox", { name: /short description/i }), {
      target: { value: "About it" },
    });
    expect(submit).toBeEnabled();
  });

  it("POSTs the new course and navigates to its editor on success", async () => {
    apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { id: "c9" } }),
    });
    await openDialog();
    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Course" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /short description/i }), {
      target: { value: "About" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/teach/courses/c9"));
    const body = JSON.parse((apiFetch.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toMatchObject({ title: "Course", slug: "course", excerpt: "About" });
  });

  // D-347/D5: text-swapped to "Creating…" with no spinner. Verb kept, spinner beside.
  it("spins beside the Creating… label while the POST is in flight", async () => {
    let release!: () => void;
    apiFetch.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve({ ok: true, json: async () => ({ success: true, data: { id: "c9" } }) });
        }),
    );
    await openDialog();
    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Course" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /short description/i }), {
      target: { value: "About" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    const btn = await screen.findByRole("button", { name: /Creating/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    release();
  });

  it("surfaces a server error without navigating", async () => {
    apiFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, error: "Slug already taken" }),
    });
    await openDialog();
    fireEvent.change(screen.getByRole("textbox", { name: /title/i }), {
      target: { value: "Course" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /short description/i }), {
      target: { value: "About" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText("Slug already taken")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
