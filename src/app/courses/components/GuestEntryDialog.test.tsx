import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GuestEntryDialog from "./GuestEntryDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en", setLocale: () => {} }),
}));

describe("GuestEntryDialog", () => {
  it("shows the choice view then the name form, and emits the trimmed name", () => {
    const onGuest = vi.fn();
    render(
      <GuestEntryDialog open courseTitle="C" loginHref="/login?next=/x" onGuest={onGuest} />,
    );
    // Choice view first.
    expect(screen.getByText("guest.entry.asGuest")).toBeInTheDocument();
    fireEvent.click(screen.getByText("guest.entry.asGuest"));
    // Name form.
    const input = screen.getByLabelText("guest.entry.nameLabel");
    fireEvent.change(input, { target: { value: "  Minh Anh  " } });
    fireEvent.click(screen.getByText("guest.entry.start"));
    expect(onGuest).toHaveBeenCalledWith("Minh Anh");
  });

  it("links 'I have an account' to the provided login href", () => {
    render(
      <GuestEntryDialog open courseTitle="C" loginHref="/login?next=/x" onGuest={vi.fn()} />,
    );
    expect(screen.getByText("guest.entry.haveAccount").closest("a")).toHaveAttribute(
      "href",
      "/login?next=/x",
    );
  });

  it("does not emit with an empty name", () => {
    const onGuest = vi.fn();
    render(<GuestEntryDialog open courseTitle="C" loginHref="/l" onGuest={onGuest} />);
    fireEvent.click(screen.getByText("guest.entry.asGuest"));
    fireEvent.click(screen.getByText("guest.entry.start"));
    expect(onGuest).not.toHaveBeenCalled();
  });
});
