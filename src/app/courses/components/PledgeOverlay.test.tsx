import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../test/render";
import PledgeOverlay from "./PledgeOverlay";

/**
 * Proctoring pledge gate (D-182): the learner is blocked until they retype the
 * pledge sentence exactly. Behaviour forks on matched vs mismatched text; the
 * "Resume" action must stay disabled while the box is empty. `onSubmit` returns
 * a boolean (the parent decides if the typed text matches), and the overlay
 * reflects that as user-visible success (cleared field) or a mismatch message.
 */

const PLEDGE = "I will not cheat on this exam";

describe("PledgeOverlay", () => {
  it("renders the pledge sentence the learner must retype", () => {
    renderWithProviders(<PledgeOverlay open pledgeText={PLEDGE} onSubmit={() => true} />);
    expect(screen.getByText(PLEDGE)).toBeInTheDocument();
    expect(screen.getByText("You left the quiz")).toBeInTheDocument();
  });

  it("keeps the Resume action blocked while the box is empty or whitespace", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => true);
    renderWithProviders(<PledgeOverlay open pledgeText={PLEDGE} onSubmit={onSubmit} />);

    const resume = screen.getByRole("button", { name: "Resume quiz" });
    expect(resume).toBeDisabled();

    // Whitespace alone does not enable it.
    await user.type(screen.getByRole("textbox"), "   ");
    expect(resume).toBeDisabled();
    // The gate never fired.
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows a mismatch message and stays blocked when the wrong text is typed", async () => {
    const user = userEvent.setup();
    // Parent contract: only the exact pledge matches.
    const onSubmit = vi.fn((typed: string) => typed === PLEDGE);
    renderWithProviders(<PledgeOverlay open pledgeText={PLEDGE} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("textbox"), "I will totally cheat");
    await user.click(screen.getByRole("button", { name: "Resume quiz" }));

    expect(onSubmit).toHaveBeenCalledWith("I will totally cheat");
    expect(await screen.findByText("Doesn't match. Retype the sentence above.")).toBeInTheDocument();
    // Wrong text is left in the field (not cleared) so the learner can fix it.
    expect(screen.getByRole("textbox")).toHaveValue("I will totally cheat");
  });

  it("clears the mismatch as soon as the learner edits the input again", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((typed: string) => typed === PLEDGE);
    renderWithProviders(<PledgeOverlay open pledgeText={PLEDGE} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("textbox"), "wrong");
    await user.click(screen.getByRole("button", { name: "Resume quiz" }));
    expect(await screen.findByText("Doesn't match. Retype the sentence above.")).toBeInTheDocument();

    await user.type(screen.getByRole("textbox"), "x");
    expect(
      screen.queryByText("Doesn't match. Retype the sentence above."),
    ).not.toBeInTheDocument();
  });

  it("accepts the exact pledge and clears the field (proceed unblocked)", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((typed: string) => typed === PLEDGE);
    renderWithProviders(<PledgeOverlay open pledgeText={PLEDGE} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("textbox"), PLEDGE);
    await user.click(screen.getByRole("button", { name: "Resume quiz" }));

    expect(onSubmit).toHaveBeenLastCalledWith(PLEDGE);
    // Success: no mismatch shown and the input is reset.
    expect(
      screen.queryByText("Doesn't match. Retype the sentence above."),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue(""));
  });

  it("submits on Enter without needing the button", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((typed: string) => typed === PLEDGE);
    renderWithProviders(<PledgeOverlay open pledgeText={PLEDGE} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("textbox"), `${PLEDGE}{Enter}`);
    expect(onSubmit).toHaveBeenCalledWith(PLEDGE);
  });
});
