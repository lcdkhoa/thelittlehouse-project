import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import CertAnchorEditor, { type Anchor } from "./CertAnchorEditor";

// jsdom lacks DOMMatrix/canvas support needed by pdfjs-dist; the component
// only needs GlobalWorkerOptions to exist at import time and getDocument to
// resolve for the PDF-preview branch.
vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      getPage: vi.fn(() =>
        Promise.resolve({
          getViewport: () => ({ width: 100, height: 100 }),
          render: () => ({ promise: Promise.resolve() }),
        }),
      ),
    }),
  })),
  GlobalWorkerOptions: {},
  version: "test",
}));

function renderEditor(props: Partial<Parameters<typeof CertAnchorEditor>[0]> = {}) {
  const onChange = vi.fn();
  const utils = renderWithProviders(
    <CertAnchorEditor
      courseId="c1"
      uploadKey="templates/c1.png"
      uploadType="image"
      anchors={[]}
      onChange={onChange}
      {...props}
    />,
  );
  return { ...utils, onChange };
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ data: { url: "https://example.com/bg.png" } }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("CertAnchorEditor", () => {
  it("fetches the presigned template URL and renders the field toggles", async () => {
    renderEditor();
    expect(fetch).toHaveBeenCalledWith(
      "/api/courses/c1/certificate/template-url?key=templates%2Fc1.png",
    );
    expect(screen.getByText("Student name")).toBeInTheDocument();
    expect(screen.getByText("QR code")).toBeInTheDocument();
    const img = await screen.findByAltText("Upload template (image or PDF)");
    expect(img).toHaveAttribute("src", "https://example.com/bg.png");
  });

  it("renders a canvas instead of an image for PDF templates", async () => {
    const { container } = renderEditor({ uploadType: "pdf" });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.querySelector("canvas")).toBeInTheDocument();
    expect(container.querySelector("img")).not.toBeInTheDocument();
  });

  it("adds a default anchor when a field checkbox is toggled on", async () => {
    const u = userEvent.setup();
    const { onChange } = renderEditor();
    await u.click(screen.getByRole("checkbox", { name: "Student name" }));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ field: "studentName", font: "script" }),
    ]);
  });

  it("removes an anchor and clears the selection when unchecked", async () => {
    const u = userEvent.setup();
    const anchor: Anchor = {
      field: "studentName",
      x: 0.5,
      y: 0.5,
      fontSize: 0.05,
      color: "#222222",
      align: "center",
      font: "script",
    };
    const { onChange, rerender } = renderEditor({ anchors: [anchor] });
    // Select it first via the on-canvas draggable label.
    await u.click(screen.getByText("Student name", { selector: "div" }));
    expect(await screen.findByText("Font size")).toBeInTheDocument();

    await u.click(screen.getByRole("checkbox", { name: "Student name" }));
    expect(onChange).toHaveBeenCalledWith([]);
    void rerender;
  });

  it("shows per-anchor property controls (align/font/color) when selected, except for qr", async () => {
    const u = userEvent.setup();
    const anchor: Anchor = {
      field: "courseTitle",
      x: 0.5,
      y: 0.5,
      fontSize: 0.05,
      color: "#222222",
      align: "center",
      font: "sans",
    };
    renderEditor({ anchors: [anchor] });
    await u.click(screen.getByText("Course title", { selector: "div" }));
    // "Align" also appears as MUI's hidden notch-width <legend><span> for the
    // outlined select — getByLabelText resolves the real <label> only.
    expect(await screen.findByLabelText("Align")).toBeInTheDocument();
    expect(screen.getByLabelText("Font")).toBeInTheDocument();
    expect(screen.getByText("Accent color")).toBeInTheDocument();
  });

  it("hides align/font/color controls for the qr field", async () => {
    const u = userEvent.setup();
    const anchor: Anchor = {
      field: "qr",
      x: 0.5,
      y: 0.5,
      fontSize: 0.12,
      color: "#222222",
      align: "center",
      font: "sans",
    };
    renderEditor({ anchors: [anchor] });
    await u.click(screen.getByText("QR code", { selector: "div" }));
    expect(await screen.findByText("Font size")).toBeInTheDocument();
    expect(screen.queryByText("Align")).not.toBeInTheDocument();
  });
});
