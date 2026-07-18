import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CertificateSettings from "./CertificateSettings";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

vi.mock("./CertAnchorEditor", () => ({ default: () => <div data-testid="anchor-editor" /> }));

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

function installFetch() {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/certificate/issued")) return { ok: true, json: async () => ({ data: [] }) };
    if (u.endsWith("/certificate/preview")) {
      return { ok: true, blob: async () => new Blob(["pdf"]) };
    }
    if (u.endsWith("/certificate/upload")) {
      return { ok: true, json: async () => ({ data: { key: "up/1", type: "image" } }) };
    }
    if (u.endsWith("/certificate") && init?.method === "PUT") {
      return { ok: true, json: async () => ({ data: {} }) };
    }
    if (u.endsWith("/certificate")) return { ok: true, json: async () => ({ data: CFG }) };
    return { ok: true, json: async () => ({ data: {} }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  installFetch();
  // jsdom lacks object-URL helpers used by the preview blob flow.
  (URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn(() => "blob:preview");
  (URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderPanel() {
  return renderWithProviders(withSnackbar(<CertificateSettings courseId="c1" />), { locale: "en" });
}

describe("CertificateSettings — preview", () => {
  it("POSTs the config to the preview endpoint and renders the result", async () => {
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/courses/c1/certificate/preview",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it("shows an error toast when preview fails", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.endsWith("/certificate/issued")) return { ok: true, json: async () => ({ data: [] }) };
      if (u.endsWith("/certificate/preview")) return { ok: false, blob: async () => new Blob() };
      if (u.endsWith("/certificate")) return { ok: true, json: async () => ({ data: CFG }) };
      return { ok: true, json: async () => ({ data: {} }) };
    });
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
  });
});

describe("CertificateSettings — field edits saved", () => {
  it("includes an edited issuer name in the PUT body", async () => {
    const fetchMock = installFetch();
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.change(screen.getByLabelText("Issuer name"), { target: { value: "Ms. Lan" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1/certificate",
        expect.objectContaining({ method: "PUT" }),
      ),
    );
    const put = fetchMock.mock.calls.find(
      (c) => String(c[0]).endsWith("/certificate") && (c[1] as RequestInit)?.method === "PUT",
    )!;
    expect(JSON.parse((put[1] as RequestInit).body as string).issuerName).toBe("Ms. Lan");
  });
});

describe("CertificateSettings — custom template upload", () => {
  it("uploads a template file and stores its key", async () => {
    const fetchMock = installFetch();
    const { container } = renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.click(screen.getByRole("button", { name: "Advanced (upload your own)" }));
    await screen.findByText("Upload template (image or PDF)");
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "template.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1/certificate/upload",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    // Once an upload exists, the anchor editor mounts.
    expect(await screen.findByTestId("anchor-editor")).toBeInTheDocument();
  });
});

describe("CertificateSettings — enable toggle", () => {
  it("saves the disabled state", async () => {
    const fetchMock = installFetch();
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.click(screen.getByLabelText("Issue certificates for this course"));
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (c) => String(c[0]).endsWith("/certificate") && (c[1] as RequestInit)?.method === "PUT",
        ),
      ).toBe(true),
    );
    const put = fetchMock.mock.calls.find(
      (c) => String(c[0]).endsWith("/certificate") && (c[1] as RequestInit)?.method === "PUT",
    )!;
    expect(JSON.parse((put[1] as RequestInit).body as string).enabled).toBe(false);
  });
});
