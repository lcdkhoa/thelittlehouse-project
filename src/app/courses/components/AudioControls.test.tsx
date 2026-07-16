import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AudioControls from "./AudioControls";

const t = (k: string) => k;

describe("AudioControls", () => {
  it("calls setRate when a speed is chosen", () => {
    const setRate = vi.fn();
    render(
      <AudioControls
        getTime={() => 5}
        seekTo={() => {}}
        setRate={setRate}
        loop={null}
        onSetA={() => {}}
        onSetB={() => {}}
        onClearLoop={() => {}}
        t={t}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "1.5×" }));
    expect(setRate).toHaveBeenCalledWith(1.5);
  });

  it("captures the current time as loop A on Set A", () => {
    const onSetA = vi.fn();
    render(
      <AudioControls
        getTime={() => 12}
        seekTo={() => {}}
        setRate={() => {}}
        loop={null}
        onSetA={onSetA}
        onSetB={() => {}}
        onClearLoop={() => {}}
        t={t}
      />,
    );
    fireEvent.click(screen.getByText("courses.audio.setA"));
    expect(onSetA).toHaveBeenCalledWith(12);
  });

  it("disables Set B until a loop A exists", () => {
    const { rerender } = render(
      <AudioControls
        getTime={() => 12}
        seekTo={() => {}}
        setRate={() => {}}
        loop={null}
        onSetA={() => {}}
        onSetB={() => {}}
        onClearLoop={() => {}}
        t={t}
      />,
    );
    expect(screen.getByText("courses.audio.setB").closest("button")).toBeDisabled();
    rerender(
      <AudioControls
        getTime={() => 12}
        seekTo={() => {}}
        setRate={() => {}}
        loop={{ a: 5, b: null }}
        onSetA={() => {}}
        onSetB={() => {}}
        onClearLoop={() => {}}
        t={t}
      />,
    );
    expect(screen.getByText("courses.audio.setB").closest("button")).not.toBeDisabled();
  });
});
