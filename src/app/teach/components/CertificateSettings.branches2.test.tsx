import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { getBrand } from "@/brands/registry";
import CertificateSettings from "./CertificateSettings";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

vi.mock("./CertAnchorEditor", () => ({
  default: ({ onChange }: { onChange: (a: unknown[]) => void }) => (
    <div data-testid="anchor-editor">
      <button onClick={() => onChange([{ field: "studentName" }])}>fire-anchor-change</button>
    </div>
  ),
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

// Deliberately omit accentColor so the component falls back to the brand ramp.
const CFG_NO_ACCENT = {
  enabled: true,
  language: "vi",
  mode: "builtin",
  templateId: "classic",
  accentColor: "",
  logoKey: null,
  signatureKey: null,
  issuerName: null,
  issuerTitle: null,
  uploadKey: null,
  uploadType: null,
  anchors: null,
};

const CFG = {
  ...CFG_NO_ACCENT,
  accentColor: "#123456",
};

function issuedWith(overrides: Partial<(typeof ISSUED)[number]>) {
  return [{ ...ISSUED[0], ...overrides }];
}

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

function installFetch(overrides?: {
  cfg?: unknown;
  issued?: unknown;
  putOk?: boolean;
  uploadOk?: boolean;
  revokeOk?: boolean;
  previewOk?: boolean;
}) {
  const o = {
    cfg: CFG,
    issued: ISSUED,
    putOk: true,
    uploadOk: true,
    revokeOk: true,
    previewOk: true,
    ...overrides,
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/certificate/issued")) {
      return { ok: true, json: async () => ({ data: o.issued }) };
    }
    if (u.endsWith("/certificate/preview")) {
      return o.previewOk
        ? { ok: true, blob: async () => new Blob(["pdf"]) }
        : { ok: false, blob: async () => new Blob() };
    }
    if (u.endsWith("/certificate/upload")) {
      return o.uploadOk
        ? { ok: true, json: async () => ({ data: { key: "up/1", type: "image" } }) }
        : { ok: false, json: async () => ({}) };
    }
    if (u.endsWith("/certificate/revoke-request")) {
      return o.revokeOk
        ? { ok: true, json: async () => ({ data: {} }) }
        : { ok: false, json: async () => ({}) };
    }
    if (u.endsWith("/certificate") && init?.method === "PUT") {
      return o.putOk
        ? { ok: true, json: async () => ({ data: {} }) }
        : { ok: false, json: async () => ({}) };
    }
    if (u.endsWith("/certificate")) return { ok: true, json: async () => ({ data: o.cfg }) };
    return { ok: true, json: async () => ({ data: {} }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  installFetch();
  (URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn(() => "blob:preview-1");
  (URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderPanel(locale: "en" | "vi" = "en") {
  return renderWithProviders(withSnackbar(<CertificateSettings courseId="c1" />), { locale });
}

describe("CertificateSettings — loadIssued non-array payload", () => {
  it("keeps the issued list empty when the API returns a non-array payload", async () => {
    installFetch({ issued: { oops: true } });
    renderPanel();
    expect(
      await screen.findByText("No certificates issued for this course yet."),
    ).toBeInTheDocument();
  });
});

describe("CertificateSettings — preview object-URL churn", () => {
  it("revokes the previous preview URL when previewing a second time", async () => {
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(2));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
  });
});

describe("CertificateSettings — accent color fallback", () => {
  it("falls back to the brand primary swatch when accentColor is empty", async () => {
    installFetch({ cfg: CFG_NO_ACCENT });
    const { container } = renderPanel();
    await screen.findByText("Completion certificate");
    const colorInput = container.querySelector('input[type="color"]') as HTMLInputElement;
    expect(colorInput.value.toLowerCase()).toBe(getBrand().ramps.primary[600].toLowerCase());
  });

  it("changing the accent color input updates the saved config", async () => {
    const fetchMock = installFetch();
    const { container } = renderPanel();
    await screen.findByText("Completion certificate");
    const colorInput = container.querySelector('input[type="color"]') as HTMLInputElement;
    fireEvent.change(colorInput, { target: { value: "#abcdef" } });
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
    expect(JSON.parse((put[1] as RequestInit).body as string).accentColor).toBe("#abcdef");
  });
});

describe("CertificateSettings — issuer name field cleared", () => {
  it("clears issuerName back to null when the field is emptied", async () => {
    const fetchMock = installFetch({ cfg: { ...CFG, issuerName: "Ms. Lan" } });
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.change(await screen.findByLabelText("Issuer name"), { target: { value: "" } });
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
    expect(JSON.parse((put[1] as RequestInit).body as string).issuerName).toBeNull();
  });
});

describe("CertificateSettings — issued list load failure", () => {
  it("swallows a network error loading issued certs and just shows the empty state", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.endsWith("/certificate/issued")) throw new Error("network down");
      if (u.endsWith("/certificate")) return { ok: true, json: async () => ({ data: CFG }) };
      return { ok: true, json: async () => ({ data: {} }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    expect(
      await screen.findByText("No certificates issued for this course yet."),
    ).toBeInTheDocument();
  });
});

describe("CertificateSettings — initial config load failure", () => {
  it("falls back to the brand-default config and still stops the loading spinner when the GET rejects", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.endsWith("/certificate/issued")) return { ok: true, json: async () => ({ data: [] }) };
      if (u.endsWith("/certificate")) throw new Error("network down");
      return { ok: true, json: async () => ({ data: {} }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    expect(await screen.findByText("Completion certificate")).toBeInTheDocument();
    // Falls back to defaults: disabled switch, builtin mode.
    expect(screen.getByLabelText("Issue certificates for this course")).not.toBeChecked();
  });
});

describe("CertificateSettings — language select", () => {
  it("changes the certificate language via the select", async () => {
    const fetchMock = installFetch();
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.mouseDown(screen.getByLabelText("Certificate language"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("English"));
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
    expect(JSON.parse((put[1] as RequestInit).body as string).language).toBe("en");
  });
});

describe("CertificateSettings — template picker", () => {
  it("selects a different built-in template", async () => {
    const fetchMock = installFetch();
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.click(screen.getByText("Modern"));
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
    expect(JSON.parse((put[1] as RequestInit).body as string).templateId).toBe("modern");
  });
});

describe("CertificateSettings — issuer title field", () => {
  it("sets issuerTitle when typed and clears it back to null when emptied", async () => {
    const fetchMock = installFetch();
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Director" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (c) => String(c[0]).endsWith("/certificate") && (c[1] as RequestInit)?.method === "PUT",
        ),
      ).toBe(true),
    );
    let put = fetchMock.mock.calls.find(
      (c) => String(c[0]).endsWith("/certificate") && (c[1] as RequestInit)?.method === "PUT",
    )!;
    expect(JSON.parse((put[1] as RequestInit).body as string).issuerTitle).toBe("Director");

    fetchMock.mockClear();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (c) => String(c[0]).endsWith("/certificate") && (c[1] as RequestInit)?.method === "PUT",
        ),
      ).toBe(true),
    );
    put = fetchMock.mock.calls.find(
      (c) => String(c[0]).endsWith("/certificate") && (c[1] as RequestInit)?.method === "PUT",
    )!;
    expect(JSON.parse((put[1] as RequestInit).body as string).issuerTitle).toBeNull();
  });
});

describe("CertificateSettings — uploadTemplate failure", () => {
  it("shows an error toast and never mounts the anchor editor when the template upload fails", async () => {
    installFetch({ uploadOk: false });
    const { container } = renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.click(screen.getByRole("button", { name: "Advanced (upload your own)" }));
    await screen.findByText("Upload template (image or PDF)");
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "template.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.queryByTestId("anchor-editor")).not.toBeInTheDocument();
  });
});

describe("CertificateSettings — anchors onChange wiring", () => {
  it("persists anchors reported by the anchor editor into the saved config", async () => {
    const fetchMock = installFetch({ cfg: { ...CFG, uploadKey: "up/1", uploadType: "image" } });
    renderPanel();
    await screen.findByText("Completion certificate");
    fireEvent.click(screen.getByRole("button", { name: "Advanced (upload your own)" }));
    const anchorEditor = await screen.findByTestId("anchor-editor");
    fireEvent.click(within(anchorEditor).getByText("fire-anchor-change"));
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
    expect(JSON.parse((put[1] as RequestInit).body as string).anchors).toEqual([
      { field: "studentName" },
    ]);
  });
});

describe("CertificateSettings — logo/signature uploads", () => {
  it("uploads a logo and a signature and shows the success chips", async () => {
    installFetch();
    const { container } = renderPanel();
    await screen.findByText("Completion certificate");

    const [logoInput, signatureInput] = Array.from(
      container.querySelectorAll('input[type="file"]'),
    ) as HTMLInputElement[];

    fireEvent.change(logoInput, {
      target: { files: [new File(["x"], "logo.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(screen.getAllByText("✓").length).toBeGreaterThanOrEqual(1));

    fireEvent.change(signatureInput, {
      target: { files: [new File(["x"], "sig.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(screen.getAllByText("✓").length).toBe(2));
  });

  it("shows a save-error toast when the logo upload fails", async () => {
    installFetch({ uploadOk: false });
    const { container } = renderPanel();
    await screen.findByText("Completion certificate");
    const logoInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(logoInput, {
      target: { files: [new File(["x"], "logo.png", { type: "image/png" })] },
    });
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.queryByText("✓")).not.toBeInTheDocument();
  });
});

describe("CertificateSettings — revoke-request failure", () => {
  it("shows an error toast and keeps the dialog open when the revoke request fails", async () => {
    installFetch({ revokeOk: false });
    renderPanel();
    await screen.findByText("Jane Doe");
    fireEvent.click(screen.getByRole("button", { name: "Request revocation" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Reason for revocation"), {
      target: { value: "Bad submission" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Submit request" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("CertificateSettings — revoke dialog close paths", () => {
  it("closes the dialog via the Cancel button", async () => {
    renderPanel();
    await screen.findByText("Jane Doe");
    fireEvent.click(screen.getByRole("button", { name: "Request revocation" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("closes the dialog on Escape (Dialog onClose)", async () => {
    renderPanel();
    await screen.findByText("Jane Doe");
    fireEvent.click(screen.getByRole("button", { name: "Request revocation" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("CertificateSettings — issued list status chips", () => {
  it("shows a Revoked chip and no revoke button for a revoked certificate", async () => {
    installFetch({ issued: issuedWith({ revoked: true }) });
    renderPanel();
    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("Revoked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request revocation" })).not.toBeInTheDocument();
  });

  it("shows a Pending review chip for a certificate with a pending revoke request", async () => {
    installFetch({ issued: issuedWith({ requestPending: true }) });
    renderPanel();
    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("Pending review")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request revocation" })).not.toBeInTheDocument();
  });
});

describe("CertificateSettings — locale-aware issued date", () => {
  it("renders the issued date using the vi-VN Intl locale branch when locale is vi", async () => {
    renderPanel("vi");
    // Exercises the `locale === "vi" ? "vi-VN" : "en-US"` branch (component
    // renders successfully with a real vi-VN-formatted date, no crash).
    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("ABC123")).toBeInTheDocument();
  });
});
