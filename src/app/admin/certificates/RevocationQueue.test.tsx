import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import RevocationQueue from "./RevocationQueue";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({
    t: (k: string, options?: Record<string, unknown>) =>
      options && "name" in options ? `${k}:${String(options.name)}` : k,
    locale: "en",
  }),
}));
const snackbar = { success: vi.fn(), error: vi.fn() };
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: () => snackbar }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const item = (over = {}) => ({
  id: "r1",
  reason: "Issued in error",
  createdAt: new Date("2026-07-01T00:00:00Z").toISOString(),
  code: "CERT-123",
  studentName: "An Nguyen",
  courseTitle: "Toán 10",
  requesterName: "Teacher One",
  ...over,
});

const renderQ = (items: ReturnType<typeof item>[]) =>
  render(
    <ThemeProvider theme={appTheme}>
      <RevocationQueue items={items} />
    </ThemeProvider>,
  );

describe("RevocationQueue", () => {
  beforeEach(() => {
    snackbar.success.mockClear();
    snackbar.error.mockClear();
    refresh.mockClear();
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) }),
    ) as unknown as typeof fetch;
  });

  it("empty state shows all clear", () => {
    renderQ([]);
    expect(screen.getByText("admin.certificates.allClear")).toBeInTheDocument();
  });

  it("renders a card per revocation request", () => {
    renderQ([item(), item({ id: "r2", studentName: "Binh", code: "CERT-999" })]);
    expect(screen.getByText("An Nguyen")).toBeInTheDocument();
    expect(screen.getByText("Binh")).toBeInTheDocument();
    expect(screen.getByText(/CERT-123/)).toBeInTheDocument();
    expect(screen.getByText(/CERT-999/)).toBeInTheDocument();
  });

  it("shows the requester name", () => {
    renderQ([item({ requesterName: "Teacher One" })]);
    expect(screen.getByText("admin.certificates.requestedBy:Teacher One")).toBeInTheDocument();
  });

  it("approve and reject still call the existing endpoints", async () => {
    const fetchMock = global.fetch as unknown as ReturnType<typeof vi.fn>;
    renderQ([item()]);
    fireEvent.click(screen.getByRole("button", { name: "admin.certificates.approve" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/certificates/CERT-123/revoke",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ action: "approve" }) }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "admin.certificates.reject" })).not.toBeDisabled(),
    );
    fetchMock.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "admin.certificates.reject" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/certificates/CERT-123/revoke",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ action: "reject" }) }),
      ),
    );
  });

  it("approves a request via PATCH and refreshes", async () => {
    const fetchMock = global.fetch as unknown as ReturnType<typeof vi.fn>;
    renderQ([item()]);
    fireEvent.click(screen.getByRole("button", { name: "admin.certificates.approve" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/certificates/CERT-123/revoke",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ action: "approve" }) }),
      ),
    );
    await waitFor(() => expect(snackbar.success).toHaveBeenCalled());
    expect(refresh).toHaveBeenCalled();
  });

  it("rejects a request via PATCH", async () => {
    const fetchMock = global.fetch as unknown as ReturnType<typeof vi.fn>;
    renderQ([item()]);
    fireEvent.click(screen.getByRole("button", { name: "admin.certificates.reject" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/certificates/CERT-123/revoke",
        expect.objectContaining({ body: JSON.stringify({ action: "reject" }) }),
      ),
    );
  });

  it("disables and shows a spinner on the clicked row's button while approving", async () => {
    let resolveFetch!: (v: unknown) => void;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = () =>
            resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
        }),
    ) as unknown as typeof fetch;
    renderQ([item(), item({ id: "r2", studentName: "Binh", code: "CERT-999" })]);
    const approveButtons = screen.getAllByRole("button", { name: "admin.certificates.approve" });
    fireEvent.click(approveButtons[0]);

    expect(approveButtons[0]).toBeDisabled();
    expect(approveButtons[1]).not.toBeDisabled(); // other row unaffected

    // D-347/D4: only the button that was actually clicked may spin. One shared
    // `busyCode` made Reject spin too, so the UI lied about which action was
    // running — the same gotcha this epic fixed for the class-invite panels.
    const rejectButtons = screen.getAllByRole("button", { name: "admin.certificates.reject" });
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
    expect(approveButtons[0]).toContainElement(screen.getByRole("progressbar"));
    // Reject on the same row is still blocked (one action per row at a time)…
    expect(rejectButtons[0]).toBeDisabled();
    // …but shows no spinner of its own.
    expect(rejectButtons[0].querySelector(".MuiCircularProgress-root")).toBeNull();
    resolveFetch(undefined);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("spins only Reject when Reject is the clicked action", async () => {
    let resolveFetch!: (v: unknown) => void;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = () =>
            resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
        }),
    ) as unknown as typeof fetch;
    renderQ([item(), item({ id: "r2", studentName: "Binh", code: "CERT-999" })]);
    const rejectButtons = screen.getAllByRole("button", { name: "admin.certificates.reject" });
    const approveButtons = screen.getAllByRole("button", { name: "admin.certificates.approve" });
    fireEvent.click(rejectButtons[0]);

    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
    expect(rejectButtons[0]).toContainElement(screen.getByRole("progressbar"));
    expect(approveButtons[0]).toBeDisabled();
    expect(approveButtons[0].querySelector(".MuiCircularProgress-root")).toBeNull();
    expect(rejectButtons[1]).not.toBeDisabled(); // other row unaffected
    resolveFetch(undefined);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows a form banner when the API rejects the action", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        status: 403,
        clone() {
          return this;
        },
        json: () =>
          Promise.resolve({ success: false, error: "Not allowed to revoke this certificate." }),
      }),
    ) as unknown as typeof fetch;
    renderQ([item()]);
    fireEvent.click(screen.getByRole("button", { name: "admin.certificates.approve" }));
    expect(await screen.findByText("Not allowed to revoke this certificate.")).toBeInTheDocument();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  // Spec §9b step 4 (D-321): the generic placeholder yields to this surface's
  // own message. (This suite's translator echoes keys, hence the raw key here.)
  it("shows a system snackbar when the API returns 500", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ success: false, error: "errors.generic" }),
      }),
    ) as unknown as typeof fetch;
    renderQ([item()]);
    fireEvent.click(screen.getByRole("button", { name: "admin.certificates.approve" }));
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("admin.certificates.error"));
  });
});
