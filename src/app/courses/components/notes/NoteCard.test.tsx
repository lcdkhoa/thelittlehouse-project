import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import NoteCard from "./NoteCard";

/** One note/highlight card (D-145): quote, timestamp chip, inline edit + delete. */

type Note = Parameters<typeof NoteCard>[0]["note"];

function noteFixture(over: Partial<Note> = {}): Note {
  return {
    id: "n1",
    body: "My note",
    color: "yellow",
    anchor: { exact: "highlighted text" },
    timestampSec: 65,
    ...over,
  } as unknown as Note;
}

function render(over: Partial<Note> = {}, props: Partial<Parameters<typeof NoteCard>[0]> = {}) {
  const onSave = vi.fn();
  const onDelete = vi.fn();
  renderWithProviders(
    <NoteCard note={noteFixture(over)} onSave={onSave} onDelete={onDelete} {...props} />,
    { locale: "en" },
  );
  return { onSave, onDelete };
}

describe("NoteCard", () => {
  it("renders the highlight quote, timestamp chip and body", () => {
    render();
    expect(screen.getByText("highlighted text")).toBeInTheDocument();
    expect(screen.getByText("My note")).toBeInTheDocument();
    expect(screen.getByText("1:05")).toBeInTheDocument(); // 65s → 1:05
  });

  it("shows the highlight-only placeholder when there is no body", () => {
    render({ body: "" });
    expect(screen.getByText("Highlight (no note)")).toBeInTheDocument();
  });

  it("edits and saves the trimmed body", () => {
    const { onSave } = render();
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "  updated  " } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(onSave).toHaveBeenCalledWith("n1", "updated");
  });

  it("cancels editing without saving", () => {
    const { onSave } = render();
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("My note")).toBeInTheDocument();
  });

  it("deletes on the trash action", () => {
    const { onDelete } = render();
    fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    expect(onDelete).toHaveBeenCalledWith("n1");
  });

  it("links the timestamp chip when a href is given", () => {
    render({}, { timestampHref: "/courses/x/learn?lesson=l1&t=65" });
    const chip = screen.getByText("1:05").closest("a");
    expect(chip).toHaveAttribute("href", "/courses/x/learn?lesson=l1&t=65");
  });
});

/**
 * Đ-7 — bề mặt HỌC SINH. Ô soạn ghi chú không có nhãn nhìn thấy (nó là một
 * popover/thẻ gọn), nên nó cần nhãn ẩn; `placeholder` không phải tên.
 */
describe("NoteCard — tên khả truy cập (Đ-7)", () => {
  it("ô soạn ghi chú tìm được bằng nhãn khi vào chế độ sửa", () => {
    // File này dùng `fireEvent` (không import userEvent) — theo đúng khuôn sẵn có.
    render();
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    expect(screen.getByLabelText("Write your note…")).toBeInstanceOf(HTMLTextAreaElement);
  });
});
