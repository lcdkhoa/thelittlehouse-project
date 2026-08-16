import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "../../../../test/render";
import ShareEntryShell from "./ShareEntryShell";

vi.mock("@/components/Header/components/UtilityControls", () => ({
  default: () => <div data-testid="utility" />,
}));

beforeAll(() => {
  // jsdom implements neither play() nor pause(); the shared MascotVideo calls both.
  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  window.HTMLMediaElement.prototype.pause = vi.fn();
});

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

describe("ShareEntryShell", () => {
  it("dựng nền, thanh trên (logo + tiện ích), mascot và nội dung con", () => {
    render(<ShareEntryShell>NỘI DUNG</ShareEntryShell>);
    expect(screen.getByAltText("Ngôi Nhà Nhỏ")).toBeInTheDocument();
    expect(screen.getByText("Ngôi Nhà Nhỏ")).toBeInTheDocument();
    expect(screen.getByTestId("utility")).toBeInTheDocument();
    expect(screen.getByLabelText(/mascot/i).tagName).toBe("VIDEO");
    expect(screen.getByText("NỘI DUNG")).toBeInTheDocument();
  });

  // Khung phải PHỦ KÍN player: nếu nó chỉ là một lớp trong luồng thì nội dung bài
  // học phía sau lộ ra và bấm được — đúng cái bug D-237 sinh ra để chặn.
  it("phủ kín màn hình, không phải một lớp trong luồng", () => {
    const { container } = render(<ShareEntryShell>X</ShareEntryShell>);
    const root = container.firstElementChild as HTMLElement;
    const style = window.getComputedStyle(root);
    expect(style.position).toBe("fixed");
    expect(style.inset).toBe("0px");
  });
});
