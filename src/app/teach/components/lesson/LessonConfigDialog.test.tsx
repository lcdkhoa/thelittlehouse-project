import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  renderWithProviders,
  screen,
  userEvent,
  waitFor,
} from "../../../../../test/render";
import LessonConfigDialog, { type LessonConfigSection } from "./LessonConfigDialog";

function makeSections(overrides: Partial<LessonConfigSection>[] = []): LessonConfigSection[] {
  const base: LessonConfigSection[] = [
    {
      id: "basic",
      label: "Basic",
      icon: <span data-testid="icon-basic" />,
      content: (
        <div>
          <label htmlFor="lesson-title-input">Lesson title</label>
          <input id="lesson-title-input" defaultValue="Intro" />
        </div>
      ),
      changed: false,
    },
    {
      id: "exam",
      label: "Exam mode",
      icon: <span data-testid="icon-exam" />,
      content: <div>Exam fields</div>,
      changed: false,
      hidden: true,
    },
    {
      id: "completion",
      label: "Completion",
      icon: <span data-testid="icon-completion" />,
      content: <div>Completion fields</div>,
      changed: true,
    },
  ];
  return base.map((s, i) => ({ ...s, ...(overrides[i] ?? {}) }));
}

describe("<LessonConfigDialog />", () => {
  it("renders title, subtitle, visible sections in rail and body, and hides hidden sections", () => {
    renderWithProviders(
      <LessonConfigDialog
        open
        title="Lesson configuration"
        subtitle="Intro · Reading"
        sections={makeSections()}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onDiscard={vi.fn()}
        onDelete={vi.fn()}
        dirty={false}
        saving={false}
      />,
    );

    expect(screen.getByText("Lesson configuration")).toBeInTheDocument();
    expect(screen.getByText("Intro · Reading")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Basic/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Completion/i })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Exam mode/i })).not.toBeInTheDocument();
    expect(screen.getByText("Completion fields")).toBeInTheDocument();
    expect(screen.getByTestId("section-changed-dot-completion")).toBeInTheDocument();
    expect(screen.queryByTestId("section-changed-dot-basic")).not.toBeInTheDocument();
  });

  it("focuses the first input in the body when opened", async () => {
    renderWithProviders(
      <LessonConfigDialog
        open
        title="Lesson configuration"
        sections={makeSections()}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onDiscard={vi.fn()}
        onDelete={vi.fn()}
        dirty={false}
        saving={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Lesson title")).toHaveFocus();
    });
  });

  it("calls onSave (never disabled) and onDelete from footer buttons", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onDelete = vi.fn();

    renderWithProviders(
      <LessonConfigDialog
        open
        title="Lesson configuration"
        sections={makeSections()}
        onClose={vi.fn()}
        onSave={onSave}
        onDiscard={vi.fn()}
        onDelete={onDelete}
        dirty={false}
        saving={false}
      />,
    );

    const saveBtn = screen.getByRole("button", { name: "Save lesson configuration" });
    expect(saveBtn).toBeEnabled();
    await user.click(saveBtn);
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Delete lesson" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("closes directly when not dirty, and shows discard strip when dirty", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onDiscard = vi.fn();

    const { rerender } = renderWithProviders(
      <LessonConfigDialog
        open
        title="Lesson configuration"
        sections={makeSections()}
        onClose={onClose}
        onSave={vi.fn()}
        onDiscard={onDiscard}
        onDelete={vi.fn()}
        dirty={false}
        saving={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <LessonConfigDialog
        open
        title="Lesson configuration"
        sections={makeSections()}
        onClose={onClose}
        onSave={vi.fn()}
        onDiscard={onDiscard}
        onDelete={vi.fn()}
        dirty
        saving={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Continue editing" }));
    expect(screen.queryByText("You have unsaved changes.")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("updates active section on rail click and on body scroll to bottom", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <LessonConfigDialog
        open
        title="Lesson configuration"
        sections={makeSections()}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onDiscard={vi.fn()}
        onDelete={vi.fn()}
        dirty={false}
        saving={false}
      />,
    );

    const basicTab = screen.getByRole("tab", { name: /Basic/i });
    const completionTab = screen.getByRole("tab", { name: /Completion/i });
    expect(basicTab).toHaveAttribute("aria-selected", "true");

    await user.click(completionTab);
    expect(completionTab).toHaveAttribute("aria-selected", "true");

    await user.click(basicTab);
    expect(basicTab).toHaveAttribute("aria-selected", "true");

    const body = screen.getByTestId("lesson-config-body");
    Object.defineProperty(body, "scrollTop", { value: 500, configurable: true });
    Object.defineProperty(body, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(body, "scrollHeight", { value: 800, configurable: true });
    fireEvent.scroll(body);
    expect(completionTab).toHaveAttribute("aria-selected", "true");
  });

  it("restores focus to the trigger button when closed", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Configure
          </button>
          <LessonConfigDialog
            open={open}
            title="Lesson configuration"
            sections={makeSections()}
            onClose={() => setOpen(false)}
            onSave={vi.fn()}
            onDiscard={vi.fn()}
            onDelete={vi.fn()}
            dirty={false}
            saving={false}
          />
        </>
      );
    }

    renderWithProviders(<Harness />);
    const trigger = screen.getByRole("button", { name: "Configure" });
    await user.click(trigger);
    await waitFor(() => {
      expect(screen.getByLabelText("Lesson title")).toHaveFocus();
    });

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });
});
