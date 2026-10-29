import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import AdmitByEmailField from "./AdmitByEmailField";

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return {
    ...actual,
    useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          admitted: ["u1"],
          skipped: [],
          invited: ["new@x.com"],
          rejected: [{ email: "t@x.com", reason: "TEACHER_ACCOUNT" }],
        },
      }),
    }),
  );
});

describe("AdmitByEmailField", () => {
  it("renders nothing when classId is null", () => {
    const { container } = renderWithProviders(
      <SnackbarProvider>
        <AdmitByEmailField classId={null} />
      </SnackbarProvider>,
      { locale: "en" },
    );
    expect(container.firstChild).toBeNull();
  });

  it("commits draft on blur before POST and surfaces rejected teachers", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <AdmitByEmailField classId="cls-m" />
      </SnackbarProvider>,
      { locale: "en" },
    );
    const input = screen.getByLabelText(/email@example.com/i);
    await user.type(input, "new@x.com");
    await user.tab(); // blur → commit chip
    await user.click(screen.getByRole("button", { name: /^Send$/i }));
    expect(fetch).toHaveBeenCalledWith(
      "/api/classes/cls-m/members",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ emails: ["new@x.com"] }),
      }),
    );
    expect(await screen.findByText(/Teacher accounts cannot be admitted/i)).toBeInTheDocument();
    expect(screen.getByText(/Invited 1/i)).toBeInTheDocument();
  });

  it("shows a spinner on the Send button while the admit request is in flight", async () => {
    let resolveFetch!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <AdmitByEmailField classId="cls-m" />
      </SnackbarProvider>,
      { locale: "en" },
    );
    const input = screen.getByLabelText(/email@example.com/i);
    await user.type(input, "new@x.com");
    await user.tab();
    await user.click(screen.getByRole("button", { name: /^Send$/i }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveFetch({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { admitted: [], skipped: [], invited: [], rejected: [] },
      }),
    });
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("P3-8: names learners already in another class together with that class's title", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            admitted: [],
            skipped: [],
            invited: [],
            rejected: [
              { email: "a@x.com", userId: "u1", reason: "IN_OTHER_CLASS", classTitle: "Morning" },
            ],
          },
        }),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <AdmitByEmailField classId="cls-m" />
      </SnackbarProvider>,
      { locale: "en" },
    );
    await user.type(screen.getByLabelText(/email@example.com/i), "a@x.com");
    await user.click(screen.getByRole("button", { name: /^Send$/i }));
    const alert = await screen.findByText(/Already in another class/i);
    expect(alert).toHaveTextContent("a@x.com — Morning");
    // The learner's row lives in the OTHER class's roster, not the one being viewed.
    expect(alert).toHaveTextContent("open that class's student list");
  });
});

describe("AdmitByEmailField embedded", () => {
  const renderField = (embedded?: boolean) =>
    renderWithProviders(
      <SnackbarProvider>
        <AdmitByEmailField classId="cls-m" embedded={embedded} />
      </SnackbarProvider>,
      { locale: "en" },
    );

  it("embedded drops the panel title; default keeps it", () => {
    const first = renderField(true);
    expect(screen.queryByText("Invite / admit by email")).not.toBeInTheDocument();
    first.unmount();
    renderField();
    expect(screen.getByText("Invite / admit by email")).toBeInTheDocument();
  });
});
