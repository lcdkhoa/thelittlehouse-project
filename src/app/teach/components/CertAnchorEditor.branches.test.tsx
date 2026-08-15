import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import CertAnchorEditor, { type Anchor } from "./CertAnchorEditor";

// jsdom lacks DOMMatrix/canvas support needed by pdfjs-dist; the component
// only needs GlobalWorkerOptions to exist at import time and getDocument to
// resolve for the PDF-preview branch.
const pdf = vi.hoisted(() => ({
  getPage: vi.fn(() =>
    Promise.resolve({
      getViewport: () => ({ width: 100, height: 100 }),
      render: () => ({ promise: Promise.resolve() }),
    }),
  ),
  getDocumentImpl: () => ({
    promise: Promise.resolve({ getPage: pdf.getPage }),
  }),
}));
vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn((...args: unknown[]) => pdf.getDocumentImpl(...(args as []))),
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

const nameAnchor: Anchor = {
  field: "studentName",
  x: 0.5,
  y: 0.5,
  fontSize: 0.05,
  color: "#222222",
  align: "center",
  font: "script",
};
const titleAnchor: Anchor = {
  field: "courseTitle",
  x: 0.2,
  y: 0.3,
  fontSize: 0.07,
  color: "#333333",
  align: "left",
  font: "sans",
};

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

describe("CertAnchorEditor — defaultAnchor field-dependent defaults", () => {
  it("gives the qr field a bigger font size and a sans (non-script) default font", async () => {
    const { onChange } = renderEditor();
    fireEvent.click(screen.getByRole("checkbox", { name: "QR code" }));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ field: "qr", fontSize: 0.12, font: "sans" }),
    ]);
  });
});

describe("CertAnchorEditor — presigned URL fetch unmounted before resolve", () => {
  it("does not throw when the component unmounts before the template-url fetch resolves", async () => {
    let resolveFetch: (v: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    const { unmount } = renderEditor();
    unmount();
    resolveFetch({ ok: true, json: async () => ({ data: { url: "https://example.com/bg.png" } }) });
    // Flush microtasks; assert nothing throws (the `active` guard swallows the late update).
    await Promise.resolve();
    await Promise.resolve();
  });
});

describe("CertAnchorEditor — presigned URL fetch failure", () => {
  it("swallows a network error fetching the template URL and shows the blank placeholder", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network down"))),
    );
    const { container } = renderEditor();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.querySelector("img")).not.toBeInTheDocument();
  });
});

describe("CertAnchorEditor — per-anchor property controls mutate only the selected anchor", () => {
  it("changing font size, align, font and color on the selected anchor leaves the other anchor untouched", async () => {
    const { onChange } = renderEditor({ anchors: [nameAnchor, titleAnchor] });
    fireEvent.pointerDown(screen.getByText("Course title", { selector: "div" }), { pointerId: 1 });
    await screen.findByText("Font size");

    // Font size slider.
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "0.2" } });
    expect(onChange).toHaveBeenLastCalledWith([
      nameAnchor,
      expect.objectContaining({ field: "courseTitle", fontSize: 0.2 }),
    ]);

    // Align select.
    fireEvent.mouseDown(screen.getByLabelText("Align"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Right"));
    expect(onChange).toHaveBeenLastCalledWith([
      nameAnchor,
      expect.objectContaining({ field: "courseTitle", align: "right" }),
    ]);

    // Font select.
    fireEvent.mouseDown(screen.getByLabelText("Font"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Serif"));
    expect(onChange).toHaveBeenLastCalledWith([
      nameAnchor,
      expect.objectContaining({ field: "courseTitle", font: "serif" }),
    ]);

    // Color input.
    fireEvent.change(screen.getByDisplayValue("#333333"), { target: { value: "#ff0000" } });
    expect(onChange).toHaveBeenLastCalledWith([
      nameAnchor,
      expect.objectContaining({ field: "courseTitle", color: "#ff0000" }),
    ]);
  });
});

describe("CertAnchorEditor — toggling off a non-selected anchor", () => {
  it("keeps the current selection when an unrelated field is unchecked", async () => {
    const { onChange } = renderEditor({ anchors: [nameAnchor, titleAnchor] });
    fireEvent.pointerDown(screen.getByText("Course title", { selector: "div" }), { pointerId: 1 });
    await screen.findByText("Font size");

    // Uncheck "Student name" (not selected) — selection should stay on courseTitle.
    fireEvent.click(screen.getByRole("checkbox", { name: "Student name" }));
    expect(onChange).toHaveBeenCalledWith([titleAnchor]);
    // The property panel (only rendered while something is selected) is still up.
    expect(screen.getByText("Font size")).toBeInTheDocument();
  });
});

describe("CertAnchorEditor — dragging an anchor", () => {
  it("updates x/y via onPointerMove while dragging, and stops on pointer up", async () => {
    const { container, onChange } = renderEditor({ anchors: [nameAnchor] });
    const label = screen.getByText("Student name", { selector: "div" });
    const box =
      container.querySelector('[style*="touch-action"], .MuiBox-root') ?? label.parentElement!;

    Object.defineProperty(box, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 }),
      configurable: true,
    });

    fireEvent.pointerDown(label, { pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 100, clientY: 50 });
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ field: "studentName", x: 0.5, y: 0.5 }),
    ]);

    // Clamped to the container's edges.
    fireEvent.pointerMove(box, { clientX: -50, clientY: 1000 });
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ field: "studentName", x: 0, y: 1 }),
    ]);

    fireEvent.pointerUp(box);
    onChange.mockClear();
    fireEvent.pointerMove(box, { clientX: 20, clientY: 20 });
    // Dragging stopped: no further onChange from a move after pointer up.
    expect(onChange).not.toHaveBeenCalled();
  });

  it("stops dragging on pointer leave", async () => {
    const { onChange } = renderEditor({ anchors: [nameAnchor] });
    const label = screen.getByText("Student name", { selector: "div" });
    const box = label.parentElement!;
    Object.defineProperty(box, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 }),
      configurable: true,
    });
    fireEvent.pointerDown(label, { pointerId: 1 });
    fireEvent.pointerLeave(box);
    onChange.mockClear();
    fireEvent.pointerMove(box, { clientX: 20, clientY: 20 });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("CertAnchorEditor — PDF page render with a real 2D context", () => {
  it("sizes the canvas and renders the PDF page once a context is available", async () => {
    const getContext = vi.fn(() => ({}));
    const restore = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error jsdom stub
    HTMLCanvasElement.prototype.getContext = getContext;
    try {
      const { container } = renderEditor({ uploadType: "pdf" });
      await waitFor(() => {
        const canvas = container.querySelector("canvas") as HTMLCanvasElement;
        expect(canvas.width).toBe(100);
        expect(canvas.height).toBe(100);
      });
      expect(pdf.getPage).toHaveBeenCalled();
    } finally {
      HTMLCanvasElement.prototype.getContext = restore;
    }
  });

  it("does not throw when getContext returns null (jsdom default)", async () => {
    const { container } = renderEditor({ uploadType: "pdf" });
    await waitFor(() => expect(pdf.getPage).toHaveBeenCalled());
    expect(container.querySelector("canvas")).toBeInTheDocument();
  });
});
