import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../test/render";
import MathAnswerField from "./MathAnswerField";

/**
 * MathLive can't mount under jsdom, so the mock is a real <span> wearing the
 * MathfieldElement surface (value / readOnly / addEventListener). Returning an
 * object from the constructor keeps `new MathfieldElement()` working.
 *
 * `mathliveLoads` selects the mathfield vs. the plain-text fallback branch. It is
 * enforced in the CONSTRUCTOR, not by throwing from the mock factory: a vi.mock
 * factory is evaluated once and cached, so a later flip of the flag would never
 * be re-read. The component builds the field inside its own try/catch, so a
 * throwing constructor reproduces "mathlive failed to load" faithfully.
 */
let mathliveLoads = true;

vi.mock("mathlive", () => {
  class MathfieldElement {
    static fontsDirectory: string | null = null;
    static soundsDirectory: string | null = "default";
    constructor() {
      if (!mathliveLoads) throw new Error("mathlive unavailable");
      const el = document.createElement("span") as unknown as HTMLSpanElement & {
        value: string;
        readOnly: boolean;
      };
      el.setAttribute("data-testid", "mathfield");
      el.value = "";
      el.readOnly = false;
      return el;
    }
  }
  return { MathfieldElement };
});

type Field = HTMLElement & { value: string; readOnly: boolean };

/** The mounted mathfield, once the dynamic import has resolved. */
const field = () => screen.findByTestId("mathfield") as Promise<Field>;

function renderField(over: Partial<React.ComponentProps<typeof MathAnswerField>> = {}) {
  const onChange = vi.fn();
  const view = renderWithProviders(
    <MathAnswerField value="" onChange={onChange} ariaLabel="Blank 1" {...over} />,
  );
  return { onChange, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  mathliveLoads = true;
});

describe("MathAnswerField — MathLive available", () => {
  it("mounts a mathfield labelled for the blank it answers", async () => {
    renderField({ ariaLabel: "Blank 2" });

    const mf = await field();
    expect(mf).toHaveAttribute("aria-label", "Blank 2");
  });

  it("seeds the field with the stored answer stripped of its $ delimiters", async () => {
    renderField({ value: "$x^2$" });

    const mf = await field();
    expect(mf.value).toBe("x^2");
  });

  it("stores typed LaTeX wrapped back into $…$", async () => {
    const { onChange } = renderField();
    const mf = await field();

    mf.value = "\\frac{1}{2}";
    mf.dispatchEvent(new Event("input"));

    expect(onChange).toHaveBeenCalledWith("$\\frac{1}{2}$");
  });

  it("stores an emptied field as an empty string, not as $$", async () => {
    // `$$` would be a non-empty answer to the grader — an emptied blank must
    // round-trip as genuinely blank.
    const { onChange } = renderField({ value: "$x$" });
    const mf = await field();

    mf.value = "   ";
    mf.dispatchEvent(new Event("input"));

    expect(onChange).toHaveBeenCalledWith("");
  });

  it("follows an external reset (a retry clearing the attempt)", async () => {
    const { rerender, onChange } = renderField({ value: "$x^2$" });
    const mf = await field();
    expect(mf.value).toBe("x^2");

    rerender(<MathAnswerField value="" onChange={onChange} ariaLabel="Blank 1" />);

    await waitFor(() => expect(mf.value).toBe(""));
  });

  it("goes read-only once the quiz is submitted", async () => {
    const { rerender, onChange } = renderField({ value: "$x$" });
    const mf = await field();
    expect(mf.readOnly).toBe(false);

    rerender(<MathAnswerField value="$x$" onChange={onChange} ariaLabel="Blank 1" disabled />);

    await waitFor(() => expect(mf.readOnly).toBe(true));
  });

  it("hides the plain-text fallback once the mathfield is live", async () => {
    renderField();
    await field();

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});

describe("MathAnswerField — MathLive fails to load", () => {
  beforeEach(() => {
    mathliveLoads = false;
    // The component logs the failure; keep the test output clean.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("degrades to a typable plain-text input rather than an unusable blank", async () => {
    renderField({ ariaLabel: "Blank 1" });

    const input = await screen.findByRole("textbox", { name: "Blank 1" });
    expect(input).toBeInTheDocument();
    expect(screen.queryByTestId("mathfield")).not.toBeInTheDocument();
  });

  it("shows the stored answer without its $ delimiters in the fallback", async () => {
    renderField({ value: "$a+b$" });

    expect(await screen.findByRole("textbox")).toHaveValue("a+b");
  });

  it("wraps fallback typing back into $…$", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField();

    await user.type(await screen.findByRole("textbox"), "z");

    expect(onChange).toHaveBeenCalledWith("$z$");
  });

  it("disables the fallback input when the quiz is read-only", async () => {
    renderField({ value: "$x$", disabled: true });

    expect(await screen.findByRole("textbox")).toBeDisabled();
  });
});
