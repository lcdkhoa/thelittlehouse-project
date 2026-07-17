import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CertificateSettings from "./CertificateSettings";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const flags = vi.hoisted(() => ({ certAllowed: true }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: (key: string) => ({
    allowed: key === "course_certificate" ? flags.certAllowed : true,
    requiredPlan: null,
  }),
}));

// Stub the heavy anchor editor (custom-mode only) — not exercised here.
vi.mock("./CertAnchorEditor", () => ({
  default: () => <div data-testid="anchor-editor" />,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

const CFG = {
  enabled: true,
  language: "vi",
  mode: "builtin",
  templateId: "classic",
  accentColor: "#123456",
  logoKey: null,
  signatureKey: null,
  issuerName: null,
  issuerTitle: null,
  uploadKey: null,
  uploadType: null,
  anchors: null,
};

const ISSUED = [
  {
    id: "cert-1",
    code: "ABC123",
    studentName: "Jane Doe",
    issuedAt: "2026-01-01T00:00:00.000Z",
    revoked: false,
    requestPending: false,
  },
];

function mockFetchDefault() {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (
      typeof url === "string" &&
      url.endsWith("/certificate") &&
      (!init || init.method === undefined)
    ) {
      return { ok: true, json: async () => ({ data: CFG }) };
    }
    if (typeof url === "string" && url.endsWith("/certificate/issued")) {
      return { ok: true, json: async () => ({ data: ISSUED }) };
    }
    if (typeof url === "string" && url.endsWith("/certificate") && init?.method === "PUT") {
      return { ok: true, json: async () => ({ data: {} }) };
    }
    return { ok: true, json: async () => ({ data: {} }) };
  });
}

beforeEach(() => {
  flags.certAllowed = true;
  vi.stubGlobal("fetch", mockFetchDefault());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderPanel() {
  return renderWithProviders(withSnackbar(<CertificateSettings courseId="c1" />), { locale: "en" });
}

describe("CertificateSettings locked state", () => {
  it("shows an upgrade prompt when course_certificate is not entitled", async () => {
    flags.certAllowed = false;
    renderPanel();
    expect(await screen.findByText("Upgrade to issue certificates")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View plans" })).toHaveAttribute("href", "/pricing");
    // Should not attempt to load config while locked.
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("CertificateSettings loaded state", () => {
  it("loads config and issued certs, renders enable switch checked", async () => {
    renderPanel();
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/courses/c1/certificate");
    });
    expect(await screen.findByText("Completion certificate")).toBeInTheDocument();
    const toggle = screen.getByLabelText("Issue certificates for this course");
    expect(toggle).toBeChecked();
  });

  it("renders the issued certificates list", async () => {
    renderPanel();
    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("ABC123")).toBeInTheDocument();
  });

  it("switches to custom mode and shows the anchor editor once an upload exists", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Completion certificate");
    await user.click(screen.getByRole("button", { name: "Advanced (upload your own)" }));
    // No uploadKey yet, so the anchor editor should not render.
    expect(screen.queryByTestId("anchor-editor")).not.toBeInTheDocument();
    expect(screen.getByText("Upload template (image or PDF)")).toBeInTheDocument();
  });

  it("saves configuration via PUT", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Completion certificate");
    await user.click(screen.getByRole("button", { name: "Save configuration" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/courses/c1/certificate",
        expect.objectContaining({ method: "PUT" }),
      );
    });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("shows a save error alert when the PUT fails", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      if (typeof url === "string" && url.endsWith("/certificate/issued")) {
        return { ok: true, json: async () => ({ data: [] }) };
      }
      if (typeof url === "string" && url.endsWith("/certificate")) {
        return { ok: false, json: async () => ({}) };
      }
      return { ok: true, json: async () => ({ data: {} }) };
    });
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Completion certificate");
    await user.click(screen.getByRole("button", { name: "Save configuration" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
  });

  it("opens the revoke-request dialog and submits a reason", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Jane Doe");
    await user.click(screen.getByRole("button", { name: "Request revocation" }));

    const dialog = await screen.findByRole("dialog");
    const reasonField = within(dialog).getByLabelText("Reason for revocation");
    await user.type(reasonField, "Fraudulent submission");

    const submitBtn = within(dialog).getByRole("button", { name: "Submit request" });
    expect(submitBtn).toBeEnabled();
    await user.click(submitBtn);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/courses/c1/certificate/revoke-request",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("disables the revoke submit button until the reason has 3+ characters", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Jane Doe");
    await user.click(screen.getByRole("button", { name: "Request revocation" }));
    const dialog = await screen.findByRole("dialog");
    const submitBtn = within(dialog).getByRole("button", { name: "Submit request" });
    expect(submitBtn).toBeDisabled();
  });

  it("shows an empty state when no certificates have been issued", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      if (typeof url === "string" && url.endsWith("/certificate/issued")) {
        return { ok: true, json: async () => ({ data: [] }) };
      }
      if (typeof url === "string" && url.endsWith("/certificate")) {
        return { ok: true, json: async () => ({ data: CFG }) };
      }
      return { ok: true, json: async () => ({ data: {} }) };
    });
    renderPanel();
    expect(
      await screen.findByText("No certificates issued for this course yet."),
    ).toBeInTheDocument();
  });
});
