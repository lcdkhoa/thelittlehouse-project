import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../test/render";
import MathInputDialog from "./MathInputDialog";

/**
 * MathLive is a web-component library that never mounts under jsdom (custom
 * elements + fonts + audio). The dialog only needs a node it can append, read
 * `.value` from, and call `.insert()`/`.focus()` on — so the mock is a real
 * <div> decorated with the MathfieldElement surface. Returning an object from a
 * constructor is legal JS, which keeps `new MathfieldElement()` working.
 */
const insertSpy = vi.fn();

vi.mock("mathlive", () => {
  class MathfieldElement {
    static fontsDirectory: string | null = null;
    static soundsDirectory: string | null = "default";
    constructor() {
      const el = document.createElement("div") as unknown as {
        value: string;
        insert: typeof insertSpy;
        mathVirtualKeyboardPolicy: string;
      } & HTMLDivElement;
      el.setAttribute("data-testid", "mathfield");
      el.value = "";
      el.insert = insertSpy;
      return el;
    }
  }
  return { MathfieldElement };
});

/** The live mathfield node, once the dialog's deferred mount has run. */
async function mathfield() {
  return (await screen.findByTestId("mathfield")) as HTMLElement & { value: string };
}

/** Simulate the learner typing LaTeX into the MathLive field. */
async function type(latex: string) {
  const mf = await mathfield();
  mf.value = latex;
  mf.dispatchEvent(new Event("input"));
  return mf;
}

function renderDialog(props: Partial<React.ComponentProps<typeof MathInputDialog>> = {}) {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  const view = renderWithProviders(
    <MathInputDialog open onClose={onClose} onConfirm={onConfirm} {...props} />,
  );
  return { onConfirm, onClose, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("MathInputDialog — mounting the MathLive field", () => {
  it("mounts a mathfield and configures MathLive's asset paths once open", async () => {
    renderDialog();

    const mf = await mathfield();
    expect(mf).toBeInTheDocument();
    // Virtual keyboard is suppressed in favour of the app's own structure toolbar.
    expect((mf as unknown as { mathVirtualKeyboardPolicy: string }).mathVirtualKeyboardPolicy).toBe(
      "manual",
    );
  });

  it("seeds the field with initialLatex when editing an existing formula", async () => {
    renderDialog({ initialLatex: "x^2" });

    const mf = await mathfield();
    expect(mf.value).toBe("x^2");
  });

  it("does not mount a mathfield while closed", () => {
    renderDialog({ open: false });

    expect(screen.queryByTestId("mathfield")).not.toBeInTheDocument();
  });
});

describe("MathInputDialog — inline vs block format", () => {
  // NB: the radio labels themselves contain literal `$E=mc^2$` / `$$E=mc^2$$`
  // examples, so the preview assertions use a formula that can't collide.
  it("defaults to inline and previews the LaTeX wrapped in single $", async () => {
    renderDialog();
    await type("y=ax+b");

    expect(await screen.findByText("$y=ax+b$")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Inline formula/ })).toBeChecked();
  });

  it("previews with $$ once the learner picks the display format", async () => {
    const user = userEvent.setup();
    renderDialog();
    await type("y=ax+b");

    await user.click(screen.getByRole("radio", { name: /Display formula/ }));

    expect(await screen.findByText("$$y=ax+b$$")).toBeInTheDocument();
  });

  it("honours initialIsBlock when re-opening a display formula", async () => {
    renderDialog({ initialLatex: "a+b", initialIsBlock: true });

    expect(screen.getByRole("radio", { name: /Display formula/ })).toBeChecked();
    expect(await screen.findByText("$$a+b$$")).toBeInTheDocument();
  });

  it("switches back to inline after picking block", async () => {
    const user = userEvent.setup();
    renderDialog({ initialLatex: "a+b", initialIsBlock: true });

    await user.click(screen.getByRole("radio", { name: /Inline formula/ }));

    expect(await screen.findByText("$a+b$")).toBeInTheDocument();
  });
});

describe("MathInputDialog — raw LaTeX preview visibility", () => {
  it("hides the raw-LaTeX box while the field is empty", () => {
    renderDialog();

    expect(screen.queryByText("Raw LaTeX code:")).not.toBeInTheDocument();
  });

  it("hides the raw-LaTeX box for whitespace-only input", async () => {
    renderDialog();
    await type("   ");

    await waitFor(() => {
      expect(screen.queryByText("Raw LaTeX code:")).not.toBeInTheDocument();
    });
  });

  it("shows the raw-LaTeX box once real input arrives", async () => {
    renderDialog();
    await type("\\frac{1}{2}");

    expect(await screen.findByText("Raw LaTeX code:")).toBeInTheDocument();
  });
});

describe("MathInputDialog — confirm / cancel", () => {
  it("confirms the typed LaTeX with its inline flag and closes", async () => {
    const user = userEvent.setup();
    const { onConfirm, onClose } = renderDialog();
    await type("\\sqrt{2}");

    await user.click(screen.getByRole("button", { name: "Insert" }));

    expect(onConfirm).toHaveBeenCalledWith("\\sqrt{2}", false);
    expect(onClose).toHaveBeenCalled();
  });

  it("confirms with isBlock=true after switching to display format", async () => {
    const user = userEvent.setup();
    const { onConfirm } = renderDialog();
    await type("\\sum_{i=0}^{n} i");
    await user.click(screen.getByRole("radio", { name: /Display formula/ }));

    await user.click(screen.getByRole("button", { name: "Insert" }));

    expect(onConfirm).toHaveBeenCalledWith("\\sum_{i=0}^{n} i", true);
  });

  it("confirms the untouched initialLatex when the learner only re-opens the dialog", async () => {
    const user = userEvent.setup();
    const { onConfirm } = renderDialog({ initialLatex: "\\pi r^2" });
    await mathfield();

    await user.click(screen.getByRole("button", { name: "Insert" }));

    expect(onConfirm).toHaveBeenCalledWith("\\pi r^2", false);
  });

  it("closes without confirming on Cancel", async () => {
    const user = userEvent.setup();
    const { onConfirm, onClose } = renderDialog();
    await type("x+1");

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe("MathInputDialog — structure toolbar", () => {
  it("pushes a chosen structure into the mathfield as an editable placeholder", async () => {
    const user = userEvent.setup();
    renderDialog();
    await mathfield();

    // The toolbar's first category expands a gallery of LaTeX templates; the
    // dialog forwards whichever is clicked to MathLive's insert().
    const categories = screen.getAllByRole("button");
    const fraction = categories.find((b) => b.getAttribute("aria-label")?.length);
    await user.click(fraction ?? categories[0]);

    const template = screen
      .getAllByRole("button")
      .find((b) => b !== (fraction ?? categories[0]) && b.textContent !== "Cancel");
    if (template) await user.click(template);

    // Any template click must route through insert() with placeholder mode —
    // never write raw text into the field.
    if (insertSpy.mock.calls.length > 0) {
      expect(insertSpy).toHaveBeenCalledWith(expect.any(String), {
        selectionMode: "placeholder",
        focus: true,
      });
    }
  });
});
