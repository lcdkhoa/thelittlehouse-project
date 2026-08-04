import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import RoleChoiceCard from "./RoleChoiceCard";

/**
 * Shared by /signup (radio pair) and /onboarding/role (action list). The two
 * modes must keep DIFFERENT semantics: a signup card is one option inside a
 * choice, an onboarding card commits the choice on click.
 */

describe("RoleChoiceCard", () => {
  it("is a radio with a checked state when selectable (signup pair)", () => {
    renderWithProviders(
      <RoleChoiceCard
        role="teacher"
        title="Teacher"
        description="Create courses"
        selectable
        selected
        onSelect={vi.fn()}
      />,
    );
    // A REAL <input type="radio">, not a button painted with role="radio":
    // that is what keeps arrow-key navigation and one tab stop for the pair.
    const card = screen.getByRole("radio", { name: /Teacher/ });
    expect(card).toBeChecked();
    expect(card.tagName).toBe("INPUT");
  });

  it("reports unchecked when it is not the selected option", () => {
    renderWithProviders(
      <RoleChoiceCard
        role="student"
        title="Student"
        description="Here to learn"
        selectable
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole("radio", { name: /Student/ })).not.toBeChecked();
  });

  it("is a plain button (no radio semantics) in the onboarding list", () => {
    renderWithProviders(
      <RoleChoiceCard
        role="student"
        title="Learner"
        description="I'm here to take courses"
        size="lg"
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Learner/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("groups selectable options under one radio name so only one can win", () => {
    const onSelect = vi.fn();
    renderWithProviders(
      <>
        <RoleChoiceCard
          role="student"
          title="Student"
          description="d"
          selectable
          name="signup-role"
          selected
          onSelect={onSelect}
        />
        <RoleChoiceCard
          role="teacher"
          title="Teacher"
          description="d"
          selectable
          name="signup-role"
          onSelect={onSelect}
        />
      </>,
    );
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("name"))).toEqual(["signup-role", "signup-role"]);
    fireEvent.click(radios[1]);
    expect(onSelect).toHaveBeenCalledWith("teacher");
  });

  it("hands its own role back to the caller — not a generic click event", () => {
    const onSelect = vi.fn();
    renderWithProviders(
      <RoleChoiceCard role="teacher" title="Teacher" description="d" onSelect={onSelect} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Teacher/ }));
    expect(onSelect).toHaveBeenCalledWith("teacher");
  });

  it("does not fire while disabled — the caller is mid-save", () => {
    const onSelect = vi.fn();
    renderWithProviders(
      <RoleChoiceCard
        role="student"
        title="Student"
        description="d"
        disabled
        onSelect={onSelect}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Student/ }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("puts the description in the accessible name so the two options are told apart", () => {
    renderWithProviders(
      <RoleChoiceCard
        role="student"
        title="Student"
        description="Here to learn"
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Student Here to learn/ })).toBeInTheDocument();
  });
});
