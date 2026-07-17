import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import CertificatesSection from "./CertificatesSection";

function course(
  overrides: Partial<{
    id: string;
    title: string;
    slug: string;
    coverImage: string | null;
    excerpt: string;
    code: string | null;
    issuedAt: string | null;
    revoked: boolean;
    enrolledAt: string;
  }> = {},
) {
  return {
    id: "c1",
    title: "Algebra Basics",
    slug: "algebra-basics",
    coverImage: null,
    excerpt: "",
    code: null,
    issuedAt: null,
    revoked: false,
    enrolledAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function jsonOk(data: unknown) {
  return { json: async () => ({ data }) } as Response;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("open", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("CertificatesSection — loading + empty", () => {
  it("shows a spinner while loading", () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    renderWithProviders(<CertificatesSection />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("shows the empty state when there are no enrolled courses at all", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonOk([]));
    renderWithProviders(<CertificatesSection />);
    expect(await screen.findByText(/no certificates yet/i)).toBeInTheDocument();
  });

  it("with earnedOnly, shows the empty state even if in-progress courses exist", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonOk([course({ code: null })]));
    renderWithProviders(<CertificatesSection earnedOnly />);
    expect(await screen.findByText(/no certificates yet/i)).toBeInTheDocument();
  });

  it("tolerates a malformed (non-array) API response by rendering the empty state", async () => {
    vi.mocked(fetch).mockResolvedValue({ json: async () => ({ data: null }) } as Response);
    renderWithProviders(<CertificatesSection />);
    expect(await screen.findByText(/no certificates yet/i)).toBeInTheDocument();
  });
});

describe("CertificatesSection — earned + in-progress sections", () => {
  it("splits courses into Earned and In-progress sections by code presence", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonOk([
        course({ id: "c1", title: "Earned Course", code: "CERT-1" }),
        course({ id: "c2", title: "In Progress Course", code: null }),
      ]),
    );
    renderWithProviders(<CertificatesSection />);
    expect(await screen.findByText("Earned Course")).toBeInTheDocument();
    expect(screen.getByText("In Progress Course")).toBeInTheDocument();
    expect(screen.getByText("Earned certificates (1)")).toBeInTheDocument();
    expect(screen.getByText("Courses in progress (1)")).toBeInTheDocument();
  });

  it("hides the in-progress section when earnedOnly is set", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonOk([
        course({ id: "c1", title: "Earned Course", code: "CERT-1" }),
        course({ id: "c2", title: "In Progress Course", code: null }),
      ]),
    );
    renderWithProviders(<CertificatesSection earnedOnly />);
    expect(await screen.findByText("Earned Course")).toBeInTheDocument();
    expect(screen.queryByText("In Progress Course")).not.toBeInTheDocument();
  });

  it("shows the issued date only when issuedAt is present", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonOk([course({ code: "CERT-1", issuedAt: "2026-03-15T00:00:00.000Z" })]),
    );
    renderWithProviders(<CertificatesSection />);
    expect(await screen.findByText(/issued on/i)).toBeInTheDocument();
  });

  it("shows a Verify link only when a code is present", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonOk([course({ code: "CERT-1" })]));
    renderWithProviders(<CertificatesSection />);
    const verify = await screen.findByRole("link", { name: /verify/i });
    expect(verify).toHaveAttribute("href", "/verify/CERT-1");
  });
});

describe("CertificatesSection — download", () => {
  it("fetches the presigned cert URL and opens it in a new tab", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonOk([course({ code: "CERT-1" })]))
      .mockResolvedValueOnce(jsonOk({ url: "https://cert.example/c1.pdf" }));
    const u = userEvent.setup();
    renderWithProviders(<CertificatesSection />);
    await u.click(await screen.findByRole("button", { name: /download certificate/i }));

    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/account/certs/c1"));
    expect(window.open).toHaveBeenCalledWith(
      "https://cert.example/c1.pdf",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("silently does nothing when the download request throws", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonOk([course({ code: "CERT-1" })]))
      .mockRejectedValueOnce(new Error("network down"));
    const u = userEvent.setup();
    renderWithProviders(<CertificatesSection />);
    const btn = await screen.findByRole("button", { name: /download certificate/i });
    await u.click(btn);

    await waitFor(() => expect(btn).not.toBeDisabled());
    expect(window.open).not.toHaveBeenCalled();
  });
});
